import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../../lib/supabase'
import { dateRangeDefault, formatDate, getLocalDate } from '../../utils/date'
import { isMissingTableError } from '../../utils/errors'

async function fetchAll(query) {
  const pageSize = 1000
  const all = []
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await query.range(offset, offset + pageSize - 1)
    if (error) {
      if (isMissingTableError(error)) return all
      throw error
    }
    all.push(...(data || []))
    if (!data || data.length < pageSize) return all
  }
}

export default function AdminTemperatureLogs() {
  const [stores, setStores] = useState([])
  const [tasks, setTasks] = useState([])
  const [logs, setLogs] = useState([])
  const [selectedStore, setSelectedStore] = useState('all')
  const [selectedTask, setSelectedTask] = useState('all')
  const [fromDate, setFromDate] = useState(dateRangeDefault())
  const [toDate, setToDate] = useState(getLocalDate())
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    async function loadFilters() {
      const [storeResult, taskResult] = await Promise.all([
        supabase.from('stores').select('id,name').eq('active', true).order('name'),
        supabase.from('task_types').select('*').eq('active', true).order('sort_order').order('name'),
      ])
      if (!active) return
      if (storeResult.error || taskResult.error) {
        setError(storeResult.error?.message || taskResult.error?.message)
        return
      }
      setStores(storeResult.data || [])
      setTasks(taskResult.data || [])
    }
    loadFilters()
    return () => { active = false }
  }, [])

  const taskById = useMemo(() => new Map(tasks.map(task => [task.id, task])), [tasks])
  const storeById = useMemo(() => new Map(stores.map(store => [store.id, store])), [stores])

  async function search(event) {
    event?.preventDefault()
    if (!fromDate || !toDate) return setError('Select both dates.')
    if (fromDate > toDate) return setError('The From date cannot be after the To date.')
    setLoading(true)
    setError('')
    try {
      const storeIds = selectedStore === 'all' ? stores.map(store => store.id) : [selectedStore]
      if (!storeIds.length) { setLogs([]); return }
      const taskFilter = rows => selectedTask === 'all' ? rows : rows.filter(row => row.task_type_id === selectedTask)
      const [temperature, checklists, completions, custom] = await Promise.all([
        fetchAll(supabase.from('temperature_logs').select('id,store_id,task_type_id,log_date,submitted_by_name,submitted_at').gte('log_date', fromDate).lte('log_date', toDate).in('store_id', storeIds).order('log_date', { ascending: false }).order('submitted_at', { ascending: false })),
        fetchAll(supabase.from('checklist_submissions').select('*').gte('log_date', fromDate).lte('log_date', toDate).in('store_id', storeIds).order('log_date', { ascending: false })),
        fetchAll(supabase.from('task_completions').select('*').gte('completion_date', fromDate).lte('completion_date', toDate).in('store_id', storeIds).order('completion_date', { ascending: false })),
        fetchAll(supabase.from('custom_log_submissions').select('*').gte('completion_date', fromDate).lte('completion_date', toDate).in('store_id', storeIds).order('completion_date', { ascending: false })),
      ])
      const combined = [
        ...taskFilter(temperature).map(row => ({ ...row, source: 'temperature', date: row.log_date, person: row.submitted_by_name })),
        ...taskFilter(checklists).map(row => ({ ...row, source: 'checklist', date: row.log_date, person: row.submitted_by_name })),
        ...taskFilter(completions).map(row => ({ ...row, source: 'completion', date: row.completion_date, person: row.completed_by_name })),
        ...taskFilter(custom).map(row => ({ ...row, source: 'custom', date: row.completion_date, person: row.completed_by_name })),
      ]
      combined.sort((a, b) => b.date.localeCompare(a.date) || String(b.created_at || b.submitted_at || '').localeCompare(String(a.created_at || a.submitted_at || '')))
      setLogs(combined)
    } catch (queryError) {
      setError(queryError.message || 'Unable to load logs.')
      setLogs([])
    } finally {
      setLoading(false)
    }
  }

  function editUrl(log) {
    const task = taskById.get(log.task_type_id)
    if (log.source === 'temperature') return `/admin/temperature/${log.id}`
    if (log.source === 'custom') return `/store/${log.store_id}/log/${log.task_type_id}/edit?submissionId=${log.id}`
    const period = encodeURIComponent(task?.time_period || 'AM')
    return `/store/${log.store_id}/${encodeURIComponent(task?.task_type || 'checklist')}/${period}/edit?date=${log.date}`
  }

  return <div>
    <form className="admin-report-filter" onSubmit={search}>
      <div className="form-section"><label htmlFor="edit-log-store">Store</label><select id="edit-log-store" value={selectedStore} onChange={event => setSelectedStore(event.target.value)}><option value="all">All Stores</option>{stores.map(store => <option key={store.id} value={store.id}>{store.name}</option>)}</select></div>
      <div className="form-section"><label htmlFor="edit-log-template">Log template</label><select id="edit-log-template" value={selectedTask} onChange={event => setSelectedTask(event.target.value)}><option value="all">All log templates</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.name} · {task.task_type === 'temperature' ? 'Temperature' : task.task_type === 'checklist' ? 'Manager Checklist' : 'Others'} · {task.time_period || 'Daily'}</option>)}</select></div>
      <div className="form-section"><label htmlFor="edit-log-from">From</label><input id="edit-log-from" type="date" value={fromDate} onChange={event => setFromDate(event.target.value)} /></div>
      <div className="form-section"><label htmlFor="edit-log-to">To</label><input id="edit-log-to" type="date" value={toDate} onChange={event => setToDate(event.target.value)} /></div>
      <button className="submit-button" type="submit" disabled={loading}>{loading ? 'Searching…' : 'Find Logs'}</button>
    </form>
    {error && <div className="error-box" role="alert">{error}</div>}
    <div className="admin-log-list">
      {logs.map(log => {
        const task = taskById.get(log.task_type_id)
        return <article className="admin-log-card" key={`${log.source}:${log.id}`}>
          <div>
            <strong>{storeById.get(log.store_id)?.name || 'Unknown store'}</strong>
            <span>{formatDate(log.date)}</span>
            <span>{task?.name || 'Log template unavailable'} · {task?.time_period || 'Daily'}</span>
            <small>{log.source === 'temperature' ? 'Temperature log' : log.source === 'checklist' ? 'Manager checklist' : log.source === 'custom' ? 'Custom log' : 'Legacy completion'} · Completed by: {log.person || 'Unknown'}</small>
          </div>
          <Link to={editUrl(log)} className="action-button">Edit Log</Link>
        </article>
      })}
      {!loading && logs.length === 0 && <div className="empty-state">No logs found for the selected filters and date range. Choose a specific log template or expand the date range.</div>}
    </div>
  </div>
}
