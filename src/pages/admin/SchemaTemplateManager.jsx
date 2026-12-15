import { useEffect, useState } from 'react'
import { getAdminSetting, saveAdminSetting } from '../../utils/adminSettings'

const newField = () => ({ id: crypto.randomUUID(), label: '', type: 'number', required: true, enforceRange: true, minValue: '', maxValue: '', decimalPlaces: 1, options: [] })

function FieldEditor({ field, index, count, onChange, onRemove }) {
  const numeric = field.type === 'number' || field.type === 'integer'
  const selectable = field.type === 'select'
  return <article className="schema-field-card">
    <div className="schema-field-top">
      <div className="form-section"><label>Field name</label><input value={field.label} onChange={e => onChange({ label: e.target.value })} placeholder={index === 0 ? 'Freezer temperature' : 'Tomato temperature'} /></div>
      <div className="form-section"><label>Input type</label><select value={field.type} onChange={e => onChange({ type: e.target.value })}><option value="number">Decimal number</option><option value="integer">Whole number</option><option value="text">Text</option><option value="date">Date</option><option value="boolean">Yes / No</option><option value="select">Dropdown</option></select></div>
      <label className="schema-field-required"><input type="checkbox" checked={field.required !== false} onChange={e => onChange({ required: e.target.checked })}/> Required</label>
      <button type="button" className="schema-field-remove" disabled={count === 1} onClick={onRemove} aria-label={`Remove field ${index + 1}`}>×</button>
    </div>
    {numeric && <div className="schema-field-options">
      <label className="schema-field-required"><input type="checkbox" checked={Boolean(field.enforceRange)} onChange={e => onChange({ enforceRange: e.target.checked })}/> Enforce range</label>
      <div className="form-section"><label>Minimum value</label><input type="number" step="any" value={field.minValue ?? ''} disabled={!field.enforceRange} onChange={e => onChange({ minValue: e.target.value })} placeholder="e.g. -18"/></div>
      <div className="form-section"><label>Maximum value</label><input type="number" step="any" value={field.maxValue ?? ''} disabled={!field.enforceRange} onChange={e => onChange({ maxValue: e.target.value })} placeholder="e.g. -15"/></div>
      <div className="form-section"><label>Decimal places</label><input type="number" min="0" max="6" step="1" value={field.type === 'integer' ? 0 : field.decimalPlaces ?? 1} disabled={field.type === 'integer'} onChange={e => onChange({ decimalPlaces: e.target.value })}/></div>
    </div>}
    {selectable && <div className="form-section"><label>Dropdown options (comma-separated)</label><input value={(field.options || []).join(', ')} onChange={e => onChange({ options: e.target.value.split(',').map(v => v.trim()).filter(Boolean) })} placeholder="Pass, Fail, N/A"/></div>}
    <div className="schema-field-hint">{numeric ? (field.enforceRange ? 'Submissions outside this numeric range will be rejected.' : 'No numeric range restriction will be applied.') : selectable ? 'Employees will choose one of these values.' : 'Field validation follows the selected input type.'}</div>
  </article>
}

export default function SchemaTemplateManager() {
  const [templates, setTemplates] = useState([])
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [fields, setFields] = useState([newField()])
  const [editingId, setEditingId] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => { getAdminSetting('schema_templates', []).then(value => { setTemplates(Array.isArray(value) ? value : []); setLoading(false) }) }, [])
  function reset() { setName(''); setDescription(''); setFields([newField()]); setEditingId(null); setError('') }
  function updateField(id, patch) { setFields(current => current.map(field => field.id === id ? { ...field, ...patch } : field)) }
  function edit(template) { setEditingId(template.id); setName(template.name); setDescription(template.description || ''); setFields((template.fields || []).map(field => ({ ...newField(), ...field, id: field.id || crypto.randomUUID() }))); setError(''); setMessage('') }
  async function save(event) {
    event.preventDefault()
    if (!name.trim()) return setError('Enter a schema name.')
    if (!fields.length || fields.some(field => !field.label.trim())) return setError('Every field needs a name.')
    for (const field of fields) {
      if ((field.type === 'number' || field.type === 'integer') && field.enforceRange && (field.minValue === '' || field.maxValue === '' || Number(field.minValue) > Number(field.maxValue))) return setError(`${field.label}: provide a valid minimum and maximum.`)
      if (field.type === 'select' && !(field.options || []).length) return setError(`${field.label}: add at least one dropdown option.`)
    }
    setSaving(true); setError(''); setMessage('')
    const next = { id: editingId || crypto.randomUUID(), name: name.trim(), description: description.trim(), fields: fields.map(field => ({ ...field, label: field.label.trim() })) }
    const updated = editingId ? templates.map(item => item.id === editingId ? next : item) : [...templates, next]
    const saveError = await saveAdminSetting('schema_templates', updated)
    if (saveError) setError(saveError.message)
    else { setTemplates(updated); setMessage(`${next.name} saved. It is now available in Store Setup.`); reset() }
    setSaving(false)
  }
  async function remove(template) {
    if (!window.confirm(`Delete schema "${template.name}"? Existing log templates are not changed.`)) return
    const updated = templates.filter(item => item.id !== template.id)
    const saveError = await saveAdminSetting('schema_templates', updated)
    if (saveError) setError(saveError.message); else setTemplates(updated)
  }

  return <section className="settings-card">
    <div className="settings-card-copy"><div className="eyebrow">Reusable validation schemas</div><h3>Temperature & product schemas</h3><p>Define reusable schemas such as Freezer, Tomato, Cooler or Hot Holding. Set required fields and numeric enforcement here, then apply a schema to one or more store log templates.</p></div>
    {error && <div className="error-box" role="alert">{error}</div>}{message && <div className="success-box compact-success" role="status">{message}</div>}
    <form onSubmit={save} className="schema-builder">
      <div className="form-section"><label>Schema name</label><input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Freezer"/></div>
      <div className="form-section"><label>Description <span className="schema-field-hint">(optional)</span></label><input value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Frozen food holding temperature requirements"/></div>
      <div className="schema-builder-heading"><div><h4>Schema fields and enforcement</h4><p>Configure the validation contract for every field.</p></div><button type="button" className="small-button" onClick={() => setFields(current => [...current, newField()])}>＋ Add field</button></div>
      {fields.map((field, index) => <FieldEditor key={field.id} field={field} index={index} count={fields.length} onChange={patch => updateField(field.id, patch)} onRemove={() => setFields(current => current.filter(item => item.id !== field.id))}/>) }
      <div className="schema-builder-actions"><button className="submit-button" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Update schema' : 'Save schema'}</button>{editingId && <button type="button" className="small-button" onClick={reset}>Cancel edit</button>}</div>
    </form>
    <div className="template-list">{loading ? <p>Loading schemas…</p> : templates.map(template => <div className="template-list-row" key={template.id}><div className="template-list-main"><strong>{template.name}</strong><span>{template.description || 'Reusable field schema'} · {template.fields?.length || 0} fields</span></div><div className="template-list-actions"><button type="button" className="small-button" onClick={() => edit(template)}>Edit schema</button><button type="button" className="delete-button" onClick={() => remove(template)}>Delete</button></div></div>)}{!loading && templates.length === 0 && <div className="empty-state">No reusable schemas yet. Create Freezer, Tomato or other product schemas above.</div>}</div>
  </section>
}
