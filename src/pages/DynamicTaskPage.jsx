import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { getLocalDate } from '../utils/date'

function DynamicTaskPage() {
  const { id: storeId, taskId, mode } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const [store, setStore] = useState(null)
  const [task, setTask] = useState(null)
  const [fields, setFields] = useState([])
  const [values, setValues] = useState({})
  const [employee, setEmployee] = useState('')
  const [notes, setNotes] = useState('')
  const [date, setDate] = useState(searchParams.get('date') || getLocalDate())
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  const submissionId = searchParams.get('submissionId')

  useEffect(() => { load() }, [storeId, taskId, mode, submissionId])

  async function load() {
    setLoading(true); setError('')
    const [storeResult, taskResult] = await Promise.all([
      supabase.from('stores').select('*').eq('id', storeId).single(),
      supabase.from('task_types').select('*').eq('id', taskId).single(),
    ])
    if (storeResult.error || taskResult.error) {
      setError(storeResult.error?.message || taskResult.error?.message || 'Task not found.')
      setLoading(false); return
    }
    const taskData = taskResult.data
    const schema = Array.isArray(taskData.schema_fields) ? taskData.schema_fields : []
    setStore(storeResult.data); setTask(taskData); setFields(schema)
    if (mode === 'edit' && submissionId) {
      const { data, error: submissionError } = await supabase.from('custom_log_submissions').select('*').eq('id', submissionId).single()
      if (submissionError) { setError(submissionError.message); setLoading(false); return }
      setValues(data.responses || {}); setEmployee(data.completed_by_name || '')
      setNotes(data.notes || ''); setDate(data.completion_date || getLocalDate())
    } else if (mode === 'view') {
      const { data, error: submissionError } = await supabase.from('custom_log_submissions').select('*').eq('store_id', storeId).eq('task_type_id', taskId).eq('completion_date', searchParams.get('date') || getLocalDate()).order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (submissionError) { setError(submissionError.message); setLoading(false); return }
      if (data) { setValues(data.responses || {}); setEmployee(data.completed_by_name || ''); setNotes(data.notes || ''); setDate(data.completion_date) }
    }
    setLoading(false)
  }

  function setFieldValue(key, value) { setValues(current => ({ ...current, [key]: value })) }

  async function submit(event) {
    event.preventDefault(); setError('')
    if (!employee.trim()) return setError('Please enter your name.')
    if (!date) return setError('Please select a date.')
    for (const field of fields) {
      const value = values[field.id]
      if (field.required && (value === undefined || value === null || value === '')) return setError(`${field.label} is required.`)
      if (value !== undefined && value !== '' && ['number', 'integer'].includes(field.type) && !Number.isFinite(Number(value))) return setError(`${field.label} must be numeric.`)
      if (field.type === 'integer' && value !== '' && value !== undefined && !Number.isInteger(Number(value))) return setError(`${field.label} must be a whole number.`)
    }
    setSaving(true)
    const payload = { store_id: storeId, task_type_id: taskId, completion_date: date, completed_by_name: employee.trim(), notes: notes.trim() || null, responses: values, schema_snapshot: fields }
    let result
    if (mode === 'edit' && submissionId) {
      result = await supabase.from('custom_log_submissions').update(payload).eq('id', submissionId)
    } else {
      const duplicate = await supabase.from('custom_log_submissions').select('id').eq('store_id', storeId).eq('task_type_id', taskId).eq('completion_date', date).limit(1).maybeSingle()
      if (duplicate.error) { setError(duplicate.error.message); setSaving(false); return }
      if (duplicate.data) { setError('This log has already been completed for this store and date.'); setSaving(false); return }
      result = await supabase.from('custom_log_submissions').insert(payload)
    }
    if (result.error) setError(result.error.message)
    else setSaved(true)
    setSaving(false)
  }

  async function deleteSubmission() {
    if (mode !== 'edit' || !submissionId) return
    if (!window.confirm(`Permanently delete this ${task?.name || 'log'} submission? This cannot be undone.`)) return
    setDeleting(true)
    setError('')
    const { error: deleteError } = await supabase
      .from('custom_log_submissions')
      .delete()
      .eq('id', submissionId)
      .eq('store_id', storeId)
      .eq('task_type_id', taskId)
    if (deleteError) {
      setError(deleteError.message || 'Unable to delete this log.')
      setDeleting(false)
      return
    }
    navigate('/admin', { replace: true })
  }

  if (loading) return <main className="content"><p>Loading task…</p></main>
  if (error && !task) return <main className="content"><div className="error-box">{error}</div><Link to={`/store/${storeId}`}>Back to store</Link></main>
  if (!task || !store) return null
  const readOnly = mode === 'view'
  if (saved) return <main className="content"><div className="success-box"><div className="success-icon">✓</div><h1>Log Saved</h1><p><strong>{task.name}</strong> for <strong>{store.name}</strong> has been saved.</p><button className="complete-button" onClick={() => navigate(`/store/${storeId}`)}>Back to Today's Tasks</button></div></main>

  return <main className="content">
    <Link to={mode === 'edit' ? '/admin' : `/store/${storeId}`} className="back-link">← Back</Link>
    <div className="form-header"><div><h1 className="page-title">{task.name}</h1><p className="subtitle">{store.name} · {task.time_period} · {task.task_type === 'other' ? (task.prompt || 'Custom log') : task.task_type}</p></div></div>
    {error && <div className="error-box">{error}</div>}
    <form className="checklist-form" onSubmit={submit}>
      <div className="form-section"><label>Log Date</label><input type="date" value={date} onChange={e => setDate(e.target.value)} disabled={readOnly} /></div>
      <div className="form-section"><label>Completed By</label><input value={employee} onChange={e => setEmployee(e.target.value)} disabled={readOnly} /></div>
      <div className="checklist-card">
        {fields.map((field, index) => <div className="checklist-question" key={field.id}>
          <div className="question-number">{index + 1}</div><div className="question-body">
            <div className="question-title">{field.label}{field.required && <span className="required-star"> *</span>}</div>
            {field.type === 'boolean' ? <div className="answer-buttons">{['Yes', 'No'].map(option => <button type="button" disabled={readOnly} key={option} className={values[field.id] === option ? 'answer-button selected' : 'answer-button'} onClick={() => setFieldValue(field.id, option)}>{option}</button>)}</div>
              : field.type === 'select' ? <select disabled={readOnly} value={values[field.id] || ''} onChange={e => setFieldValue(field.id, e.target.value)}><option value="">Select…</option>{(field.options || ['Yes', 'No', 'N/A']).map(option => <option key={option} value={option}>{option}</option>)}</select>
              : <input disabled={readOnly} type={field.type === 'date' ? 'date' : field.type === 'number' || field.type === 'integer' ? 'number' : 'text'} step={field.type === 'number' ? 'any' : undefined} value={values[field.id] ?? ''} onChange={e => setFieldValue(field.id, e.target.value)} />}
          </div>
        </div>)}
        {fields.length === 0 && <div className="empty-state">This log template has no fields. Ask an administrator to configure its schema.</div>}
      </div>
      <div className="form-section"><label>Overall Notes</label><textarea rows="4" value={notes} onChange={e => setNotes(e.target.value)} disabled={readOnly} /></div>
      {!readOnly && <div className="admin-edit-actions">
        {mode === 'edit' && submissionId && <button type="button" className="action-button danger" onClick={deleteSubmission} disabled={saving || deleting}>{deleting ? 'Deleting…' : 'Delete Log'}</button>}
        <button className="submit-button" disabled={saving || deleting || fields.length === 0}>{saving ? 'Saving…' : mode === 'edit' ? 'Save Changes' : 'Complete Log'}</button>
      </div>}
    </form>
  </main>
}
export default DynamicTaskPage
