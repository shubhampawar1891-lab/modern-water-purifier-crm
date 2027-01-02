import React, { useState, useEffect, useCallback, useRef } from 'react';
import TechnicianReport from './TechnicianReport.jsx';
import BookingOtp from './BookingOtp.jsx';
const css = `
.mwp-tech {
  min-height: 100vh;
  background: #f1f5f9;
  color: #0f172a;
  font-family: Arial, sans-serif;
}
.mwp-tech * { box-sizing: border-box; }
.mwp-tech .tech-header {
  background: #075da8;
  color: white;
  padding: 18px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}
.mwp-tech .tech-main {
  max-width: 1100px;
  margin: auto;
  padding: 16px;
}
.mwp-tech .tech-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin: 16px 0;
}
.mwp-tech .tech-stat,
.mwp-tech .tech-card {
  background: white;
  border: 1px solid #dbe4ee;
  border-radius: 14px;
  padding: 16px;
  overflow-wrap: anywhere;
}
.mwp-tech .tech-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
  gap: 14px;
}
.mwp-tech .tech-button {
  border: 0;
  border-radius: 9px;
  padding: 12px 16px;
  min-height: 44px;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  text-decoration: none;
  text-align: center;
  display: inline-block;
}
.mwp-tech .tech-button:disabled {
  opacity: .6;
  cursor: not-allowed;
}
.mwp-tech .tech-blue {
  background: #0768be;
  color: white;
}
.mwp-tech .tech-green {
  background: #15803d;
  color: white;
}
.mwp-tech .tech-light {
  background: #e6eef7;
  color: #16436b;
}
.mwp-tech .tech-status {
  display: inline-block;
  background: #fff1d6;
  color: #92400e;
  border-radius: 20px;
  padding: 6px 12px;
  font-size: 13px;
  font-weight: bold;
}
.mwp-tech .tech-progress {
  background: #dbeafe;
  color: #1d4ed8;
}
.mwp-tech .tech-error {
  background: #fee2e2;
  color: #991b1b;
  padding: 12px;
  border-radius: 8px;
  margin: 12px 0;
}
.mwp-tech .tech-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 16px;
}
.mwp-tech .tech-actions > * {
  flex: 1 1 120px;
}
.mwp-tech p {
  line-height: 1.5;
  margin: 8px 0;
}
`;

function formatDate(value) {
  if (!value) return '-';
  const parts = String(value).split('-');
  if (parts.length !== 3) return value;
  return parts[2] + '-' + parts[1] + '-' + parts[0];
}

function getPhone(value) {
  const phone = String(value || '')
    .replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(phone) ? phone : '';
}

export default function TechnicianPanel({
  supabase,
  onLogout,
  onRefreshApp
}) {
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const requestRef = useRef(0);

  const loadJobs = useCallback(async (silent = false) => {
    const request = ++requestRef.current;

    if (!silent) setLoading(true);
    setError('');

    try {
      const rows = [];
      const pageSize = 200;

      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabase
          .from('crm_technician_jobs')
          .select('*')
          .order('booking_id', { ascending: false })
          .range(offset, offset + pageSize - 1);

        if (request !== requestRef.current) return;
        if (error) throw error;

        rows.push(...(data || []));

        if (!data || data.length < pageSize) break;
      }

      if (request === requestRef.current) {
        setJobs(rows);
      }
    } catch (err) {
      if (request === requestRef.current) {
        setJobs([]);
        setError(err.message || 'कामे लोड झाली नाहीत.');
      }
    } finally {
      if (request === requestRef.current) {
        setLoading(false);
      }
    }
  }, [supabase]);

  useEffect(() => {
    loadJobs();

    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadJobs(true);
      }
    }, 30000);

    return () => {
      clearInterval(timer);
      requestRef.current++;
    };
  }, [loadJobs]);

  async function startWork(bookingId) {
    if (busy) return;

    setBusy(true);
    setActionError('');

    try {
      const { error } = await supabase.rpc(
        'crm_technician_start_job',
        { p_booking_id: bookingId }
      );

      if (error) throw error;

      await loadJobs();
    } catch (err) {
      setActionError(
        err.message || 'काम सुरू करता आले नाही.'
      );
      await loadJobs(true);
    } finally {
      setBusy(false);
    }
  }

  const pendingCount = jobs.filter(
    j => j.service_status === 'pending'
  ).length;

  const progressCount = jobs.filter(
    j => j.service_status === 'in_progress'
  ).length;

  return (
    <div className="mwp-tech">
      <style>{css}</style>

      <header className="tech-header">
        <div className="mwp-workspace-brand"><div>
          <strong>Modern Water Purifier</strong>
          <p>Technician Workspace</p>
        </div></div>

        <button type="button" className="tech-button tech-light" disabled={busy} onClick={onRefreshApp}>↻ App Refresh / ॲप अपडेट</button>
        <button
          className="tech-button tech-light"
          onClick={onLogout}
        >
          Logout / लॉगआउट
        </button>
      </header>

      <main className="tech-main">
        <h2>माझी कामे / My Jobs</h2>

        <button
          className="tech-button tech-blue"
          disabled={loading || busy}
          onClick={() => loadJobs()}
        >
          Refresh Jobs
        </button>

        {!loading && !error && (
          <div className="tech-stats">
            <div className="tech-stat">
              <p>बाकी कामे / Pending</p>
              <h2>{pendingCount}</h2>
            </div>

            <div className="tech-stat">
              <p>सुरू असलेली कामे</p>
              <h2>{progressCount}</h2>
            </div>
          </div>
        )}

        {loading && <p>Loading jobs...</p>}

        {error && (
          <div className="tech-error">{error}</div>
        )}

        {actionError && (
          <div className="tech-error">
            {actionError}
          </div>
        )}

        {!loading && !error && jobs.length === 0 && (
          <div className="tech-card">
            सध्या कोणतीही कामे बाकी नाहीत.
          </div>
        )}

        {!loading && !error && (
          <div className="tech-grid">
            {jobs.map(job => {
              const phone = getPhone(job.customer_phone);

              return (
                <section
                  className="tech-card"
                  key={job.booking_id}
                >
                  <small>
                    Booking #{job.booking_id}
                  </small>

                  <h3>{job.customer_name}</h3>

                  <span className={
                    'tech-status ' +
                    (job.service_status === 'in_progress'
                      ? 'tech-progress' : '')
                  }>
                    {job.service_status === 'in_progress'
                      ? 'In Progress' : 'Pending'}
                  </span>

                  <p>
                    <b>काम:</b> {job.work_type}
                  </p>

                  <p>
                    <b>तारीख:</b>
                    {' '}{formatDate(job.scheduled_date)}
                  </p>

                  <p>
                    <b>मोबाइल:</b>
                    {' '}{job.customer_phone || '-'}
                  </p>

                  <p>
                    <b>पत्ता:</b>
                    {' '}{job.customer_address || '-'}
                  </p>

                  <p>
                    <b>एरिया:</b> {job.area || '-'}
                  </p>

                  <p>
                    <b>RO:</b> {job.ro_brand || '-'}
                    {' '}{job.model || ''}
                  </p>

                  {job.notes && (
                    <p>
                      <b>कामाच्या सूचना:</b> {job.notes}
                    </p>
                  )}
{job.service_status === 'in_progress' && (
  <>
    <TechnicianReport key={job.booking_id} supabase={supabase} bookingId={job.booking_id}/>
    <BookingOtp key={'send-'+job.booking_id} supabase={supabase} bookingId={job.booking_id} mode="send"/>
  </>
)}
                  <div className="tech-actions">
                    {phone && (
                      <a
                        className="tech-button tech-green"
                        href={'tel:' + phone}
                      >
                        Call Customer
                      </a>
                    )}

                    {job.service_status === 'pending' && (
                      <button
                        className="tech-button tech-blue"
                        disabled={busy}
                        onClick={() =>
                          startWork(job.booking_id)
                        }
                      >
                        {busy ? 'Saving...' : 'Start Work'}
                      </button>
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}

        <p style={{
          textAlign: 'center',
          color: '#64748b',
          marginTop: 24,
          fontSize: 12
        }}>
          © 2026 Modern Water Purifier
        </p>
      </main>
    </div>
  );
}
