import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiCall } from '../../lib/api';
import { showToast } from '../../lib/toast';
import { useDeliveryLocation } from '../../context/LocationContext';
import Spinner from '../Spinner';
import EmptyState from '../EmptyState';

const TYPE_ICONS = {
  Home: 'fa-house',
  Work: 'fa-briefcase',
  Hotel: 'fa-hotel',
  Other: 'fa-location-dot'
};

export default function AccountAddressesSection() {
  const navigate = useNavigate();
  const { setConfirmedLocation } = useDeliveryLocation();

  const [addresses, setAddresses] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const loadAddresses = useCallback(async () => {
    setError('');
    try {
      const res = await apiCall('/api/addresses');
      setAddresses(res.data || []);
    } catch (e) {
      setError(e.message || 'Could not load saved addresses');
      setAddresses([]);
    }
  }, []);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  function syncLocationContext(addr) {
    if (!addr) return;
    const summary = [addr.area, addr.city, addr.pincode].filter(Boolean).join(', ');
    if (summary) {
      setConfirmedLocation(summary, addr.latitude && addr.longitude ? { latitude: addr.latitude, longitude: addr.longitude } : null);
    }
    try {
      sessionStorage.setItem('fm_selected_address_id', String(addr.id));
    } catch { /* ignore */ }
  }

  async function handleSetDefault(addr) {
    if (busyId) return;
    setBusyId(addr.id);
    try {
      const res = await apiCall(`/api/addresses/${addr.id}/default`, { method: 'PUT' });
      syncLocationContext(res.data || addr);
      showToast('Default delivery address updated');
      await loadAddresses();
    } catch (e) {
      showToast(e.message || 'Could not update default address', 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || busyId) return;
    setBusyId(deleteTarget.id);
    try {
      await apiCall(`/api/addresses/${deleteTarget.id}`, { method: 'DELETE' });
      showToast('Address deleted', 'info');
      setDeleteTarget(null);
      await loadAddresses();
    } catch (e) {
      showToast(e.message || 'Could not delete address', 'error');
    } finally {
      setBusyId(null);
    }
  }

  function handleSelectForDelivery(addr) {
    syncLocationContext(addr);
    showToast(`Delivery location set to ${addr.label || addr.addressType || addr.area}`);
  }

  if (addresses === null) return <Spinner className="mt-3" />;
  if (error) return <EmptyState icon="fa-triangle-exclamation" title={error} />;

  return (
    <div className="d-flex flex-column gap-3">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
        <p className="text-muted small mb-0">
          Manage your saved delivery addresses (Home, Work, Hotel, Other) with GPS detection.
        </p>
        <button
          type="button"
          className="btn btn-fm btn-sm"
          onClick={() => navigate('/add-address?redirect=' + encodeURIComponent('/account?section=addresses'))}
        >
          <i className="fa-solid fa-plus me-1"></i>Add New Address
        </button>
      </div>

      {!addresses.length ? (
        <EmptyState
          icon="fa-location-dot"
          title="No saved addresses yet"
          text="Add your delivery address using GPS or manual entry."
        />
      ) : (
        addresses.map(a => {
          const typeLabel = a.addressType || a.label || 'Home';
          const icon = TYPE_ICONS[typeLabel] || 'fa-location-dot';
          return (
            <div className="fm-acc-card" key={a.id}>
              <div className="d-flex justify-content-between align-items-start gap-2 mb-2">
                <div className="d-flex align-items-center gap-2 flex-wrap">
                  <span className="fm-addr-type-chip">
                    <i className={`fa-solid ${icon} me-1`}></i>{typeLabel}
                  </span>
                  {a.isDefault ? (
                    <span className="badge" style={{ background: '#FEF3C7', color: '#92400E' }}>
                      <i className="fa-solid fa-star me-1"></i>Default
                    </span>
                  ) : null}
                </div>
                <div className="d-flex gap-1">
                  <button
                    type="button"
                    className="btn btn-sm btn-fm-outline"
                    onClick={() => navigate('/add-address?redirect=' + encodeURIComponent('/account?section=addresses'), { state: { address: a } })}
                    title="Edit address"
                  >
                    <i className="fa-solid fa-pen"></i>
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm btn-outline-danger"
                    onClick={() => setDeleteTarget(a)}
                    disabled={busyId === a.id}
                    title="Delete address"
                  >
                    <i className="fa-solid fa-trash"></i>
                  </button>
                </div>
              </div>

              <div className="small text-dark fw-medium mb-1">
                {[a.doorNumber, a.towerFloor, a.street, a.area, a.landmark].filter(Boolean).join(', ')}
              </div>
              <div className="small text-muted mb-2">
                {[a.city, a.state, a.pincode].filter(Boolean).join(', ')}
              </div>
              {a.receiverName || a.receiverPhone ? (
                <div className="small text-muted mb-3">
                  <i className="fa-solid fa-user me-1"></i>
                  {a.receiverName || 'Receiver'} {a.receiverPhone ? `• +91 ${a.receiverPhone}` : ''}
                </div>
              ) : null}

              <div className="d-flex gap-2 flex-wrap">
                {!a.isDefault ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-fm-outline"
                    onClick={() => handleSetDefault(a)}
                    disabled={busyId === a.id}
                  >
                    {busyId === a.id ? 'Updating...' : 'Set as Default'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm btn-light border"
                  onClick={() => handleSelectForDelivery(a)}
                >
                  <i className="fa-solid fa-location-crosshairs me-1 text-danger"></i>Use for Delivery
                </button>
              </div>
            </div>
          );
        })
      )}

      {deleteTarget ? (
        <div className="fm-confirm-backdrop" role="dialog" aria-modal="true">
          <div className="fm-confirm-dialog">
            <h4 className="h6 fw-bold mb-2">Delete Address?</h4>
            <p className="small text-muted mb-3">
              Remove <strong>{deleteTarget.addressType || deleteTarget.label || 'this address'}</strong> ({deleteTarget.area}, {deleteTarget.city})?
            </p>
            <div className="d-flex justify-content-end gap-2">
              <button type="button" className="btn btn-sm btn-light border" onClick={() => setDeleteTarget(null)} disabled={Boolean(busyId)}>
                Cancel
              </button>
              <button type="button" className="btn btn-sm btn-danger" onClick={confirmDelete} disabled={Boolean(busyId)}>
                {busyId ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
