import React, { useEffect, useState } from 'react';

const PAGE_SIZE = 20;

export default function CompletionAudit({ supabase }) {

  const [rows, setRows] = useState([]);
  const [page, setPage] = useState(0);
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [hasMore, setHasMore] = useState(false);

  useEffect(() => {

    let active = true;

    async function loadAudit() {

      setLoading(true);
      setError('');
      setRows([]);

      try {

        const { data, error } = await supabase
          .from('crm_completion_audit')
          .select('*')
          .order('completed_at', { ascending: false })
          .order('booking_id', { ascending: false })
          .range(
            page * PAGE_SIZE,
            page * PAGE_SIZE + PAGE_SIZE
          );

        if (!active) return;

        if (error) throw error;

        const list = data || [];

        setHasMore(list.length > PAGE_SIZE);
        setRows(list.slice(0, PAGE_SIZE));

      } catch (err) {

        if (active) {
          setError('Audit नोंदी लोड झाल्या नाहीत.');
        }

      } finally {

        if (active) setLoading(false);

      }
    }

    loadAudit();

    return () => {
      active = false;
    };

  }, [supabase, page, refresh]);

  function formatTime(value) {

    if (!value) return '-';

    return new Date(value).toLocaleString('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });

  }

  return (

    <section style={{
      background: '#ffffff',
      color: '#0f172a',
      border: '1px solid #e2e8f0',
      borderRadius: 14,
      padding: 18,
      marginTop: 20
    }}>

      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12
      }}>

        <h3 style={{ margin: 0 }}>
          काम पूर्ण केल्याची नोंद / Completion Audit
        </h3>

        <button
          type="button"
          disabled={loading}
          onClick={() => setRefresh(v => v + 1)}
        >
          Refresh
        </button>

      </div>

      {loading && <p>Loading...</p>}

      {error && (
        <p style={{ color: '#dc2626' }}>
          {error}
        </p>
      )}

      {!loading && !error && rows.length === 0 && (
        <p>अद्याप Audit नोंदी नाहीत.</p>
      )}

      {!loading && !error && rows.length > 0 && (

        <div style={{
          overflowX: 'auto',
          marginTop: 16
        }}>

          <table style={{
            width: '100%',
            minWidth: 800,
            borderCollapse: 'collapse',
            textAlign: 'left',
            fontSize: 13
          }}>

            <thead style={{
              background: '#eff6ff'
            }}>
              <tr>
                {[
                  'Booking',
                  'Customer',
                  'Technician',
                  'Work Type',
                  'Completed By',
                  'Method',
                  'Reason',
                  'Date & Time'
                ].map(label => (
                  <th key={label} style={{ padding: 12 }}>
                    {label}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>

              {rows.map(row => (

                <tr
                  key={row.booking_id}
                  style={{
                    borderBottom: '1px solid #e2e8f0'
                  }}
                >

                  <td style={{ padding: 12 }}>
                    #{row.booking_id}
                  </td>

                  <td style={{ padding: 12 }}>
                    {row.customer_name}
                  </td>

                  <td style={{ padding: 12 }}>
                    {row.technician_name || '-'}
                  </td>

                  <td style={{ padding: 12 }}>
                    {row.work_type}
                  </td>

                  <td style={{ padding: 12 }}>
                    {row.actor_role}
                  </td>

                  <td style={{ padding: 12 }}>
                    {row.completion_method === 'sms_otp'
                      ? 'SMS OTP'
                      : 'Emergency Completion'}
                  </td>

                  <td style={{
                    padding: 12,
                    minWidth: 160,
                    overflowWrap: 'anywhere'
                  }}>
                    {row.override_reason || '-'}
                  </td>

                  <td style={{ padding: 12 }}>
                    {formatTime(row.completed_at)}
                  </td>

                </tr>

              ))}

            </tbody>

          </table>

        </div>

      )}

      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'flex-end',
        gap: 12,
        marginTop: 16
      }}>

        <button
          type="button"
          disabled={loading || page === 0}
          onClick={() => setPage(v => v - 1)}
        >
          Previous
        </button>

        <span>Page {page + 1}</span>

        <button
          type="button"
          disabled={loading || !hasMore || Boolean(error)}
          onClick={() => setPage(v => v + 1)}
        >
          Next
        </button>

      </div>

    </section>

  );

}
