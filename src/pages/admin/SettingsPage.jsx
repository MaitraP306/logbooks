import SchemaTemplateManager from './SchemaTemplateManager'
import { useEffect, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { getAdminSetting, saveAdminSetting } from '../../utils/adminSettings'
function SettingsPage() {
  const [stores, setStores] = useState([])
  const [allowStoreRemoval, setAllowStoreRemoval] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')

  useEffect(() => {
    loadStores()
  }, [])

  async function loadStores() {
    setLoading(true)
    setError('')

    const [storesResult, removalSetting] = await Promise.all([
      supabase.from('stores').select('*').order('name'),
      getAdminSetting('allow_store_removal', false),
    ])

    if (storesResult.error) {
      setError(storesResult.error.message)
      setLoading(false)
      return
    }

    setStores(storesResult.data || [])
    setAllowStoreRemoval(removalSetting === true)

    setLoading(false)
  }

  async function saveSettings(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    setMessage('')

    const saveError = await saveAdminSetting('allow_store_removal', allowStoreRemoval)
    if (saveError) {
      setError(saveError.message)
      setSaving(false)
      return
    }

    setMessage('Settings saved.')
    setSaving(false)
  }

  if (loading) {
    return <div className="admin-settings"><p>Loading settings...</p></div>
  }

  return (
    <div className="admin-settings">
      <div className="admin-section-header">
        <div>
          <div className="eyebrow">Administration</div>
          <h2>Additional Settings</h2>
          <p>Configure store-level permissions.</p>
        </div>
      </div>

      <SchemaTemplateManager />

      {error && <div className="error-box" role="alert">{error}</div>}
      {message && <div className="success-box compact-success" role="status">{message}</div>}

      <section className="settings-card settings-permission-card">
        <div className="settings-card-copy">
          <div className="eyebrow">Store management</div>
          <h3>Allow store removal</h3>
          <p>When disabled, stores cannot be deactivated from Store Setup. Existing logs are never deleted.</p>
        </div>
        <label className="switch-control">
          <input type="checkbox" checked={allowStoreRemoval} onChange={event => setAllowStoreRemoval(event.target.checked)} />
          <span className="switch-track" aria-hidden="true"><span /></span>
          <span>{allowStoreRemoval ? 'Enabled' : 'Blocked'}</span>
        </label>
      </section>

    </div>
  )
}


export default SettingsPage
