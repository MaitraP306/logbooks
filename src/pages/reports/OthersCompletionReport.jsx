import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { dateRangeDefault, formatDate, getLocalDate } from '../../utils/date'
import { isMissingTableError } from '../../utils/errors'

export default function OthersCompletionReport() {
  const [stores, setStores] = useState([])
  const [storeId, setStoreId] = useState('all')
  const [from, setFrom] = useState(dateRangeDefault())
  const [to, setTo] = useState(getLocalDate())
  const [tasks, setTasks] = useState([])
  const [selectedTask, setSelectedTask] = useState('all')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    Promise.all([
      supabase.from('stores').select('id,name').eq('active', true).order('name'),
      supabase.from('task_types').select('id,name,task_type').eq('active', true).order('name')
    ]).then(([storesResult, tasksResult]) => {
      if (storesResult.error) setError(storesResult.error.message)
      else setStores(storesResult.data || [])
      if (tasksResult.error) setError(tasksResult.error.message)
      else setTasks((tasksResult.data || []).filter(task => task.task_type === 'other'))
    })
  }, [])

  async function search() {
    if (from > to) return setError('From date cannot be after To date.')
    setLoading(true); setError('')
    let query = supabase.from('task_completions')
      .select('id,store_id,task_type_id,completion_date,completed_at,completed_by_name,task_types(name,task_type)')
      .gte('completion_date', from).lte('completion_date', to)
      .order('completion_date', { ascending: false })
    if (storeId !== 'all') query = query.eq('store_id', storeId)
    if (selectedTask !== 'all') query = query.eq('task_type_id', selectedTask)
    const { data, error: e } = await query
    if (e && !isMissingTableError(e)) setError(e.message)
    else setRows((data || []).filter(row => row.task_types?.task_type === 'other'))
    setLoading(false)
  }

  return <section className="admin-panel-stack">
    <div className="admin-section-header"><div><div className="eyebrow">Completion report</div><h2>Other Logs</h2><p>Review completed custom log tasks across stores.</p></div></div>
    <div className="admin-report-filter">
      <div className="form-section"><label>Store</label><select value={storeId} onChange={e => setStoreId(e.target.value)}><option value="all">All Stores</option>{stores.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
      <div className="form-section"><label htmlFor="other-task-select">Log</label><select id="other-task-select" value={selectedTask} onChange={e => setSelectedTask(e.target.value)}><option value="all">All Logs</option>{tasks.map(task => <option key={task.id} value={task.id}>{task.name}</option>)}</select></div>
      <div className="form-section"><label>From</label><input type="date" value={from} onChange={e => setFrom(e.target.value)} /></div>
      <div className="form-section"><label>To</label><input type="date" value={to} onChange={e => setTo(e.target.value)} /></div>
      <button className="submit-button" onClick={search} disabled={loading}>{loading ? 'Searching…' : 'Find Logs'}</button>
    </div>
    {error && <div className="error-box">{error}</div>}
    <div className="admin-log-list">{rows.map(row => <article className="admin-log-card" key={row.id}>
      <div><strong>{stores.find(s => s.id === row.store_id)?.name || 'Unknown Store'}</strong><span>{formatDate(row.completion_date)}</span><span>{row.task_types?.name || 'Other log'}</span><small>Completed by: {row.completed_by_name || 'Unknown'}</small></div>
    </article>)}
    {!loading && rows.length === 0 && <div className="empty-state">No other logs found for the selected period.</div>}</div>
  </section>
}
