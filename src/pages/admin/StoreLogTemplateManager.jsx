import { useEffect, useState } from 'react'
import { getAdminSetting, saveAdminSetting } from '../../utils/adminSettings'

const blankField = () => ({ id: crypto.randomUUID(), label: '', type: 'text', required: true, enforceRange: false, minValue: '', maxValue: '', decimalPlaces: 1, options: [] })

function TemplateField({ field, index, count, update, remove }) {
  const numeric = field.type === 'number' || field.type === 'integer'
  return <article className="schema-field-card">
    <div className="schema-field-top">
      <div className="form-section"><label>Field name</label><input value={field.label} onChange={e => update({ label: e.target.value })} placeholder={`e.g. ${index === 0 ? 'Freezer temperature' : 'Inspection result'}`}/></div>
      <div className="form-section"><label>Input type</label><select value={field.type} onChange={e => update({ type: e.target.value })}><option value="text">Text</option><option value="number">Decimal number</option><option value="integer">Whole number</option><option value="date">Date</option><option value="boolean">Yes / No</option><option value="select">Dropdown</option></select></div>
      <label className="schema-field-required"><input type="checkbox" checked={field.required !== false} onChange={e => update({ required: e.target.checked })}/> Required</label>
      <button type="button" className="schema-field-remove" disabled={count === 1} onClick={remove} aria-label="Remove field">×</button>
    </div>
    {numeric && <div className="schema-field-options"><label className="schema-field-required"><input type="checkbox" checked={Boolean(field.enforceRange)} onChange={e => update({ enforceRange: e.target.checked })}/> Enforce range</label><div className="form-section"><label>Minimum</label><input type="number" step="any" value={field.minValue ?? ''} disabled={!field.enforceRange} onChange={e => update({ minValue: e.target.value })}/></div><div className="form-section"><label>Maximum</label><input type="number" step="any" value={field.maxValue ?? ''} disabled={!field.enforceRange} onChange={e => update({ maxValue: e.target.value })}/></div><div className="form-section"><label>Decimal places</label><input type="number" min="0" max="6" value={field.type === 'integer' ? 0 : field.decimalPlaces ?? 1} disabled={field.type === 'integer'} onChange={e => update({ decimalPlaces: e.target.value })}/></div></div>}
    {field.type === 'select' && <div className="form-section"><label>Dropdown options (comma-separated)</label><input value={(field.options || []).join(', ')} onChange={e => update({ options: e.target.value.split(',').map(value => value.trim()).filter(Boolean) })} placeholder="Pass, Fail, N/A"/></div>}
  </article>
}

export default function StoreLogTemplateManager({ store }) {
  const [templates, setTemplates] = useState([])
  const [schemas, setSchemas] = useState([])
  const [name, setName] = useState('')
  const [type, setType] = useState('temperature')
  const [period, setPeriod] = useState('AM')
  const [prompt, setPrompt] = useState('')
  const [schemaId, setSchemaId] = useState('')
  const [fields, setFields] = useState([blankField()])
  const [editingId, setEditingId] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    let mounted = true
    Promise.all([getAdminSetting('store_log_templates', []), getAdminSetting('schema_templates', [])]).then(([all, schemaList]) => {
      if (!mounted) return
      setTemplates(Array.isArray(all) ? all : []); setSchemas(Array.isArray(schemaList) ? schemaList : [])
    }).catch(reason => { if (mounted) setError(reason.message || 'Unable to load log templates.') })
    return () => { mounted = false }
  }, [store.id])

  const storeTemplates = templates.filter(item => item.store_id === store.id)
  function reset() { setName(''); setType('temperature'); setPeriod('AM'); setPrompt(''); setSchemaId(''); setFields([blankField()]); setEditingId(null); setError('') }
  function updateField(id, patch) { setFields(current => current.map(field => field.id === id ? { ...field, ...patch } : field)) }
  function edit(item) { setEditingId(item.id); setName(item.name); setType(item.type); setPeriod(item.period || 'AM'); setPrompt(item.prompt || ''); setSchemaId(item.schema_id || ''); setFields((item.fields || []).map(field => ({ ...blankField(), ...field, id: field.id || crypto.randomUUID() }))); setError(''); setMessage(''); document.querySelector('.store-log-template-editor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }
  function applySchema(id) {
    setSchemaId(id)
    const schema = schemas.find(item => item.id === id)
    if (schema) setFields(schema.fields.map(field => ({ ...blankField(), ...field, id: crypto.randomUUID() })))
  }
  async function save(event) {
    event.preventDefault()
    if (!name.trim()) return setError('Enter a log template name.')
    if (type === 'other' && !prompt.trim()) return setError('Describe what this custom log is for.')
    if (!fields.length || fields.some(field => !field.label.trim())) return setError('Every schema field needs a name.')
    for (const field of fields) {
      if ((field.type === 'number' || field.type === 'integer') && field.enforceRange && (field.minValue === '' || field.maxValue === '' || Number(field.minValue) > Number(field.maxValue))) return setError(`${field.label}: provide a valid minimum and maximum.`)
      if (field.type === 'select' && !(field.options || []).length) return setError(`${field.label}: add at least one dropdown option.`)
    }
    setSaving(true); setError(''); setMessage('')
    const item = { id: editingId || crypto.randomUUID(), store_id: store.id, name: name.trim(), type, period, prompt: type === 'other' ? prompt.trim() : '', schema_id: schemaId || null, fields: fields.map(field => ({ ...field, label: field.label.trim() })) }
    const updated = editingId ? templates.map(row => row.id === editingId ? item : row) : [...templates, item]
    const saveError = await saveAdminSetting('store_log_templates', updated)
    if (saveError) setError(saveError.message)
    else { setTemplates(updated); setMessage(`${item.name} saved for ${store.name}.`); reset() }
    setSaving(false)
  }
  async function remove(item) {
    if (!window.confirm(`Remove "${item.name}" from ${store.name}?`)) return
    const updated = templates.filter(row => row.id !== item.id)
    const saveError = await saveAdminSetting('store_log_templates', updated)
    if (saveError) setError(saveError.message); else { setTemplates(updated); if (editingId === item.id) reset() }
  }

  return <section className="admin-subsection">
    <div className="admin-section-header"><div><div className="eyebrow">{store.name}</div><h3>Log Templates</h3><p>Build the logs employees will complete at this store. Reusable schemas can be maintained in Additional Settings.</p></div></div>
    {error && <div className="error-box" role="alert">{error}</div>}{message && <div className="success-box compact-success" role="status">{message}</div>}
    <form className="temperature-item-form schema-builder store-log-template-editor" onSubmit={save}>
      <div className="form-section"><label>Log name</label><input value={name} onChange={e => setName(e.target.value)} placeholder="Opening temperature check"/></div>
      <div className="form-section"><label>Log type</label><select value={type} onChange={e => setType(e.target.value)}><option value="temperature">Temperature Log</option><option value="checklist">Manager Checklist</option><option value="other">Others</option></select></div>
      <div className="form-section"><label>Task period</label><select value={period} onChange={e => setPeriod(e.target.value)}><option>AM</option><option>PM</option><option>Daily</option><option>Weekly</option><option>Monthly</option></select></div>
      {type === 'other' && <div className="form-section"><label>Prompt / description</label><textarea rows="3" value={prompt} onChange={e => setPrompt(e.target.value)} placeholder="Describe what employees should complete…"/></div>}
      <div className="form-section"><label>Start from a reusable schema</label><select value={schemaId} onChange={e => applySchema(e.target.value)}><option value="">Build fields manually</option>{schemas.map(schema => <option key={schema.id} value={schema.id}>{schema.name}</option>)}</select><span className="schema-field-hint">Applying a schema copies its fields and enforcement into this log. You can still customize them below.</span></div>
      <div className="schema-builder-heading"><div><h4>Log fields</h4><p>{fields.length} field{fields.length === 1 ? '' : 's'} · Configure type, required state and validation.</p></div><button type="button" className="small-button" onClick={() => setFields(current => [...current, blankField()])}>＋ Add field</button></div>
      {fields.map((field, index) => <TemplateField key={field.id} field={field} index={index} count={fields.length} update={patch => updateField(field.id, patch)} remove={() => setFields(current => current.filter(row => row.id !== field.id))}/>)}
      <div className="schema-builder-actions"><button className="submit-button" disabled={saving}>{saving ? 'Saving…' : editingId ? 'Save changes' : 'Create log template'}</button>{editingId && <button type="button" className="small-button" onClick={reset}>Cancel edit</button>}</div>
    </form>
    <div className="template-list">{storeTemplates.map(item => <div className="template-list-row" key={item.id}><div className="template-list-main"><strong>{item.name}</strong><span>{item.type === 'other' ? 'Others' : item.type === 'checklist' ? 'Manager Checklist' : 'Temperature Log'} · {item.period || 'AM'} · {item.fields?.length || 0} fields</span></div><div className="template-list-actions"><button type="button" className="small-button" onClick={() => edit(item)}>Edit template</button><button type="button" className="delete-button" onClick={() => remove(item)}>Remove</button></div></div>)}{storeTemplates.length === 0 && <div className="empty-state">No custom log templates configured for this store.</div>}</div>
  </section>
}
