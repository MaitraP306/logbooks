import { useEffect, useMemo, useState } from 'react'

import ReportFilter from '../../components/reports/ReportFilter'
import ReportStatus from '../../components/reports/ReportStatus'
import { supabase } from '../../lib/supabase'
import { dateRangeDefault, formatDate, getLocalDate } from '../../utils/date'
import { isMissingTableError } from '../../utils/errors'

function ManagerChecklistReport() {

  const [stores, setStores] =
    useState([])

  const [tasks, setTasks] =
    useState([])

  const [selectedStore, setSelectedStore] =
    useState('all')

  const [selectedChecklist, setSelectedChecklist] = useState('all')

  const [fromDate, setFromDate] =
    useState(dateRangeDefault())

  const [toDate, setToDate] =
    useState(getLocalDate())

  const [rows, setRows] =
    useState([])

  const [loading, setLoading] =
    useState(false)

  const [initialLoading, setInitialLoading] =
    useState(true)

  const [error, setError] =
    useState('')

  const [selectedSummary, setSelectedSummary] = useState(null)
  const [summaryLoading, setSummaryLoading] = useState(false)
  const [summaryError, setSummaryError] = useState('')


  useEffect(() => {
    loadFilters()
    // Initial report filters are loaded once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])


  async function loadFilters() {

    setInitialLoading(true)
    setError('')


    const [
      storesResult,
      tasksResult
    ] = await Promise.all([

      supabase
        .from('stores')
        .select('*')
        .eq('active', true)
        .order('name'),

      supabase
        .from('task_types')
        .select('*')
        .eq('active', true)
        .order('sort_order')

    ])


    if (storesResult.error) {
      setError(storesResult.error.message)
      setInitialLoading(false)
      return
    }


    if (tasksResult.error) {
      setError(tasksResult.error.message)
      setInitialLoading(false)
      return
    }


    const loadedStores =
      storesResult.data || []

    // This report covers all non-temperature tasks. In the actual schema,
    // task_type values include walkthrough, daily_fryer_check_list and
    // weekly_cleaning; there is no generic 'checklist' value.
    const loadedTasks =
      (tasksResult.data || []).filter(
        task => task.task_type !== 'temperature'
      )


    setStores(loadedStores)
    setTasks(loadedTasks)

    setInitialLoading(false)


    loadReport(
      loadedStores,
      loadedTasks,
      'all',
      fromDate,
      toDate,
      ''
    )
  }


  async function loadReport(
    loadedStores = stores,
    loadedTasks = tasks,
    storeFilter = selectedStore,
    from = fromDate,
    to = toDate,
    checklistFilter = selectedChecklist
  ) {

    if (!from || !to) {
      setError(
        'Please select both dates.'
      )
      return
    }


    if (from > to) {
      setError(
        'From date cannot be after To date.'
      )
      return
    }


    setLoading(true)
    setError('')


    const reportTasks = loadedTasks.filter(task =>
      checklistFilter === 'all' || task.id === checklistFilter
    )

    const selectedStoreIds =
      storeFilter === 'all'
        ? loadedStores.map(
            store => store.id
          )
        : [storeFilter]


    if (
      selectedStoreIds.length === 0
    ) {
      setRows([])
      setLoading(false)
      return
    }


    const [
      checklistResult,
      genericResult,
      customResult
    ] = await Promise.all([

      supabase
        .from('checklist_submissions')
        .select(
          'store_id, task_type_id, log_date'
        )
        .gte('log_date', from)
        .lte('log_date', to)
        .in(
          'store_id',
          selectedStoreIds
        ),

      supabase
        .from('task_completions')
        .select('store_id, task_type_id, completion_date')
        .gte('completion_date', from)
        .lte('completion_date', to)
        .in('store_id', selectedStoreIds),

      supabase.from('custom_log_submissions')
        .select('store_id,task_type_id,completion_date')
        .gte('completion_date', from).lte('completion_date', to)
        .in('store_id', selectedStoreIds)

    ])


    if (
      checklistResult.error &&
      !isMissingTableError(
        checklistResult.error
      )
    ) {
      setError(
        checklistResult.error.message
      )
      setLoading(false)
      return
    }


    if (
      genericResult.error &&
      !isMissingTableError(
        genericResult.error
      )
    ) {
      setError(
        genericResult.error.message
      )
      setLoading(false)
      return
    }


    if (customResult.error && !isMissingTableError(customResult.error)) {
      setError(customResult.error.message); setLoading(false); return
    }

    const completionSet =
      new Set()


    for (
      const row
      of checklistResult.data || []
    ) {

      completionSet.add(
        `${row.store_id}|${row.log_date}|${row.task_type_id}`
      )
    }


    for (const row of genericResult.data || []) completionSet.add(`${row.store_id}|${row.completion_date}|${row.task_type_id}`)
    for (const row of customResult.data || []) {
      // loadedTasks already excludes temperature task types. Any matching
      // active task is therefore a checklist/other task for this report.
      const task = reportTasks.find(item => item.id === row.task_type_id)
      if (task) {
        completionSet.add(
          `${row.store_id}|${row.completion_date}|${row.task_type_id}`
        )
      }
    }


    const dateRows = []


    let cursor =
      new Date(
        `${from}T00:00:00`
      )

    const end =
      new Date(
        `${to}T00:00:00`
      )


    while (cursor <= end) {

      const year =
        cursor.getFullYear()

      const month =
        String(
          cursor.getMonth() + 1
        ).padStart(2, '0')

      const day =
        String(
          cursor.getDate()
        ).padStart(2, '0')


      const dateString =
        `${year}-${month}-${day}`


      for (
        const storeId
        of selectedStoreIds
      ) {

        const store =
          loadedStores.find(
            current =>
              current.id === storeId
          )


        const periodValues = {}


        for (
          const period of [
            'AM',
            'PM',
            'EVENING'
          ]
        ) {

          const periodTasks =
            reportTasks.filter(
              task =>
                task.time_period ===
                period
            )


          const complete =
            periodTasks.length > 0 &&
            periodTasks.every(task =>
              completionSet.has(
                `${storeId}|${dateString}|${task.id}`
              )
            )


          periodValues[period] =
            periodTasks.length === 0
              ? '—'
              : complete
                ? '✓'
                : 'NC'
        }


        dateRows.push({
          date: dateString,
          storeId,
          storeName:
            store?.name || '',
          ...periodValues
        })
      }


      cursor.setDate(
        cursor.getDate() + 1
      )
    }


    // Display the newest dates first; keep stores alphabetically ordered within each date.
    dateRows.sort((a, b) =>
      b.date.localeCompare(a.date) ||
      a.storeName.localeCompare(b.storeName)
    )

    setRows(dateRows)
    setLoading(false)
  }


  const stats =
    useMemo(() => {

      const total = rows.reduce(
        (count, row) => count + ['AM', 'PM', 'EVENING'].filter(period => row[period] !== '—').length,
        0
      )

      const completed =
        rows.reduce(
          (count, row) =>
            count +
            (row.AM === '✓'
              ? 1
              : 0) +
            (row.PM === '✓'
              ? 1
              : 0) +
            (row.EVENING === '✓'
              ? 1
              : 0),
          0
        )


      return {
        total,
        completed,
        percentage:
          total === 0
            ? 0
            : Math.round(
                completed /
                total *
                100
              )
      }

    }, [rows])


  async function openSummary(row, period) {
    setSelectedSummary({ storeName: row.storeName, date: row.date, period, status: row[period], records: [] })
    setSummaryLoading(true)
    setSummaryError('')

    try {
      const periodTasks = tasks.filter(task =>
        task.time_period === period &&
        (selectedChecklist === 'all' || task.id === selectedChecklist)
      )

      const records = await Promise.all(periodTasks.map(async task => {
        // Prefer the migrated/custom submission. Legacy rows may still exist,
        // so checking the legacy table first can hide the migrated responses.
        const customResult = await supabase
          .from('custom_log_submissions')
          .select('*')
          .eq('store_id', row.storeId)
          .eq('task_type_id', task.id)
          .eq('completion_date', row.date)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (customResult.error && !isMissingTableError(customResult.error)) {
          throw customResult.error
        }

        if (customResult.data) {
          return {
            task,
            submission: null,
            answers: [],
            items: [],
            completion: null,
            customSubmission: customResult.data
          }
        }

        // Fall back to the legacy checklist tables for records not migrated.
        const submissionResult = await supabase
          .from('checklist_submissions')
          .select('*')
          .eq('store_id', row.storeId)
          .eq('task_type_id', task.id)
          .eq('log_date', row.date)
          .order('submitted_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (submissionResult.error && !isMissingTableError(submissionResult.error)) {
          throw submissionResult.error
        }

        if (submissionResult.data) {
          const [answersResult, itemsResult] = await Promise.all([
            supabase
              .from('checklist_answers')
              .select('*')
              .eq('submission_id', submissionResult.data.id)
              .order('created_at'),
            supabase
              .from('checklist_items')
              .select('*')
              .eq('task_type_id', task.id)
              .eq('active', true)
              .order('sort_order')
              .order('created_at')
          ])

          if (answersResult.error && !isMissingTableError(answersResult.error)) {
            throw answersResult.error
          }
          if (itemsResult.error && !isMissingTableError(itemsResult.error)) {
            throw itemsResult.error
          }

          return {
            task,
            submission: submissionResult.data,
            answers: answersResult.data || [],
            items: itemsResult.data || [],
            completion: null,
            customSubmission: null
          }
        }

        // Final fallback: completion-only records without entered responses.
        const completionResult = await supabase
          .from('task_completions')
          .select('*')
          .eq('store_id', row.storeId)
          .eq('task_type_id', task.id)
          .eq('completion_date', row.date)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle()

        if (completionResult.error && !isMissingTableError(completionResult.error)) {
          throw completionResult.error
        }

        return {
          task,
          submission: null,
          answers: [],
          items: [],
          completion: completionResult.data || null,
          customSubmission: null
        }
      }))

      setSelectedSummary(prev => prev ? { ...prev, records } : prev)
    } catch (error) {
      setSummaryError(error.message || 'Unable to load the entered checklist data.')
    } finally {
      setSummaryLoading(false)
    }
  }


  return (
    <div>

      <div className="report-section-heading">

        <div>

          <h2>
            Manager Checklist Completion
          </h2>

          <p>
            Manager walkthroughs and other
            checklist tasks are reported here.
          </p>

        </div>

      </div>


      <ReportFilter
        stores={stores}
        selectedStore={selectedStore}
        setSelectedStore={
          setSelectedStore
        }
        fromDate={fromDate}
        setFromDate={setFromDate}
        toDate={toDate}
        setToDate={setToDate}
        selectedChecklist={selectedChecklist}
        setSelectedChecklist={setSelectedChecklist}
        checklistOptions={tasks}
        onApply={() => loadReport(stores, tasks, selectedStore, fromDate, toDate, selectedChecklist)}
        loading={loading}
      />


      {error && (
        <div className="error-box">
          {error}
        </div>
      )}


      {!initialLoading && (

        <div className="completion-score">

          <div>

            <span>
              Completion Score
            </span>

            <strong>
              {stats.percentage}%
            </strong>

          </div>

          <div className="score-detail">
            {stats.completed}/
            {stats.total} slots
          </div>

        </div>

      )}


      <div className="report-card">

        <div className="report-table-wrapper">

          <table className="report-table">

            <thead>

              <tr>

                <th>
                  Date
                </th>

                <th>
                  AM
                </th>

                <th>
                  PM
                </th>

                <th>
                  Evening
                </th>

              </tr>

            </thead>


            <tbody>

              {rows.map(row => (

                <tr
                  key={
                    `${row.storeId}-${row.date}`
                  }
                >

                  <td>

                    <strong>
                      {formatDate(
                        row.date
                      )}
                    </strong>

                    {selectedStore ===
                      'all' && (

                      <small className="report-store-name">
                        {row.storeName}
                      </small>

                    )}

                  </td>


                  <td>
                    <button
                      type="button"
                      className="report-status-button"
                      onClick={() => openSummary(row, 'AM')}
                      aria-label={`View AM summary for ${row.storeName || 'store'} on ${formatDate(row.date)}`}
                    >
                      <ReportStatus status={row.AM} />
                    </button>
                  </td>


                  <td>
                    <button
                      type="button"
                      className="report-status-button"
                      onClick={() => openSummary(row, 'PM')}
                      aria-label={`View PM summary for ${row.storeName || 'store'} on ${formatDate(row.date)}`}
                    >
                      <ReportStatus status={row.PM} />
                    </button>
                  </td>


                  <td>
                    <button
                      type="button"
                      className="report-status-button"
                      onClick={() => openSummary(row, 'EVENING')}
                      aria-label={`View EVENING summary for ${row.storeName || 'store'} on ${formatDate(row.date)}`}
                    >
                      <ReportStatus status={row.EVENING} />
                    </button>
                  </td>

                </tr>

              ))}


              {rows.length === 0 && (

                <tr>

                  <td
                    colSpan="4"
                    className="empty-table"
                  >
                    No manager checklist records
                    found.
                  </td>

                </tr>

              )}

            </tbody>

          </table>

        </div>

      </div>


      <div className="report-legend">

        <span className="legend-complete">
          ✓ Complete
        </span>

        <span className="legend-missing">
          NC = Not Complete
        </span>

      </div>


      {selectedSummary && (
        <div className="report-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedSummary(null) }}>
          <section className="report-modal report-modal-wide" role="dialog" aria-modal="true" aria-labelledby="report-summary-title">
            <div className="report-modal-header">
              <div><div className="eyebrow">Entered data</div><h2 id="report-summary-title">Manager Checklist Details</h2><p className="modal-subtitle">{selectedSummary.storeName} · {formatDate(selectedSummary.date)} · {selectedSummary.period}</p></div>
              <button type="button" className="modal-close" onClick={() => setSelectedSummary(null)} aria-label="Close summary">×</button>
            </div>
            <div className="report-summary-content">
              {summaryLoading && <div className="summary-loading">Loading entered checklist data…</div>}
              {summaryError && <div className="error-box">{summaryError}</div>}
              {!summaryLoading && !summaryError && selectedSummary.records.map(({ task, submission, answers, items, completion, customSubmission }) => (
                <div className="summary-record" key={task.id}>
                  <div className="summary-record-header"><div><strong>{task.name}</strong><span>{task.time_period}</span></div><ReportStatus status={customSubmission || submission || completion ? '✓' : 'NC'} /></div>
                  {customSubmission ? (
                    <>
                      <table className="report-table report-summary-table"><tbody>
                        <tr><th>Completed by</th><td>{customSubmission.completed_by_name || '—'}</td></tr>
                        <tr><th>Log date</th><td>{formatDate(customSubmission.completion_date)}</td></tr>
                        <tr><th>Notes</th><td>{customSubmission.notes || '—'}</td></tr>
                      </tbody></table>
                      <div className="summary-subheading">Template responses</div>
                      <div className="report-table-wrapper"><table className="report-table report-summary-table"><thead><tr><th>Field</th><th>Response</th></tr></thead><tbody>
                        {(customSubmission.schema_snapshot || []).map(field => <tr key={field.id}><td>{field.label}</td><td>{String(customSubmission.responses?.[field.id] ?? '—')}</td></tr>)}
                      </tbody></table></div>
                    </>
                  ) : submission ? (
                    <>
                      <table className="report-table report-summary-table"><tbody>
                        <tr><th>Completed by</th><td>{submission.submitted_by_name || '—'}</td></tr>
                        <tr><th>Log date</th><td>{formatDate(submission.log_date)}</td></tr>
                        <tr><th>Submitted</th><td>{submission.submitted_at ? new Date(submission.submitted_at).toLocaleString() : '—'}</td></tr>
                        <tr><th>Notes</th><td>{submission.notes || '—'}</td></tr>
                      </tbody></table>
                      <div className="summary-subheading">Question responses</div>
                      <div className="report-table-wrapper"><table className="report-table report-summary-table"><thead><tr><th>Question</th><th>Response</th><th>Notes</th></tr></thead><tbody>
                        {answers.map(answer => { const item = items.find(current => current.id === answer.checklist_item_id); return <tr key={answer.id}><td>{item?.question || item?.name || 'Question'}</td><td><strong>{answer.answer || '—'}</strong></td><td>{answer.notes || '—'}</td></tr> })}
                      </tbody></table></div>
                    </>
                  ) : completion ? <div className="summary-empty">Task completed without a checklist submission record. Completion record: {completion.completion_date || selectedSummary.date || '—'}.</div> : <div className="summary-empty">No data was entered for this task.</div>}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

export default ManagerChecklistReport
