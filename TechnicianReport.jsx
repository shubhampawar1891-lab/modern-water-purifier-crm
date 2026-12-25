import React, { useEffect, useState, useRef } from 'react';

const emptyReport = {
  problem_reported: '',
  work_done: '',
  parts_replaced: '',
  next_service_date: '',
  notes: ''
};

const fieldStyle = {
  width: '100%',
  padding: '12px',
  border: '1px solid #cbd5e1',
  borderRadius: '8px',
  background: '#ffffff',
  color: '#0f172a',
  fontSize: '14px',
  boxSizing: 'border-box',
  marginTop: '6px'
};

const buttonStyle = {
  width: '100%',
  padding: '12px',
  border: 'none',
  borderRadius: '8px',
  background: '#2563eb',
  color: '#ffffff',
  fontWeight: '600',
  cursor: 'pointer'
};

export default function TechnicianReport({
  supabase,
  bookingId
}) {
  const [report, setReport] = useState(emptyReport);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const busy = useRef(false);

  useEffect(() => {
    let cancelled = false;

    async function loadReport() {
      setLoading(true);
      setLoadError('');
      setMessage('');
      setReport({ ...emptyReport });

      try {
        const { data, error } = await supabase
          .from('crm_technician_reports')
          .select(`
            problem_reported,
            work_done,
            parts_replaced,
            next_service_date,
            notes
          `)
          .eq('booking_id', bookingId)
          .maybeSingle();

        if (cancelled) return;
        if (error) throw error;

        setReport({
          problem_reported: data?.problem_reported ?? '',
          work_done: data?.work_done ?? '',
          parts_replaced: data?.parts_replaced ?? '',
          next_service_date: data?.next_service_date ?? '',
          notes: data?.notes ?? ''
        });
      } catch (err) {
        if (!cancelled) {
          setLoadError('रिपोर्ट लोड झाला नाही.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    loadReport();

    return () => {
      cancelled = true;
    };
  }, [supabase, bookingId, retry]);

  function updateReport(name, value) {
    setReport(prev => ({
      ...prev,
      [name]: value
    }));

    setMessage('');
  }

  async function saveReport() {
    if (busy.current || loading || loadError) return;

    if (!report.work_done.trim()) {
      setError(true);
      setMessage('कृपया केलेले काम लिहा.');
      return;
    }

    busy.current = true;
    setSaving(true);
    setError(false);
    setMessage('');

    try {
      const { error } = await supabase.rpc(
        'crm_technician_save_report',
        {
          p_booking_id: bookingId,
          p_problem: report.problem_reported,
          p_work_done: report.work_done,
          p_parts: report.parts_replaced,
          p_next_service_date:
            report.next_service_date || null,
          p_notes: report.notes
        }
      );

      if (error) throw error;

      setMessage('रिपोर्ट यशस्वीपणे सेव्ह झाला!');
    } catch (err) {
      setError(true);
      setMessage(
        'रिपोर्ट सेव्ह झाला नाही. Booking आणि इंटरनेट तपासा.'
      );
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const fields = [
    ['problem_reported', 'मशीनचा प्रॉब्लेम / Problem'],
    ['work_done', 'केलेले काम / Work Done'],
    ['parts_replaced', 'बदललेले पार्ट्स / Spare Parts'],
    ['notes', 'अतिरिक्त सूचना / Notes']
  ];

  return (
    <section
      style={{
        marginTop: '18px',
        padding: '16px',
        background: '#f1f5f9',
        border: '1px solid #cbd5e1',
        borderRadius: '12px',
        color: '#0f172a'
      }}
    >
      <h3 style={{ marginTop: 0 }}>
        सेवा रिपोर्ट / Service Report
      </h3>

      {loading ? (
        <p>रिपोर्ट लोड होत आहे...</p>
      ) : loadError ? (
        <>
          <p style={{ color: '#b91c1c' }}>{loadError}</p>
          <button
            type="button"
            style={buttonStyle}
            onClick={() => setRetry(v => v + 1)}
          >
            Retry / पुन्हा प्रयत्न करा
          </button>
        </>
      ) : (
        <>
          {fields.map(([name, label]) => (
            <label
              key={name}
              style={{
                display: 'block',
                marginBottom: '14px',
                fontWeight: 600
              }}
            >
              {label}

              <textarea
                style={fieldStyle}
                rows={3}
                maxLength={2000}
                disabled={saving}
                value={report[name]}
                onChange={e =>
                  updateReport(name, e.target.value)
                }
              />
            </label>
          ))}

          <label
            style={{
              display: 'block',
              marginBottom: '16px',
              fontWeight: 600
            }}
          >
            पुढील सर्व्हिस / Next Service Date

            <input
              type="date"
              style={fieldStyle}
              disabled={saving}
              value={report.next_service_date}
              onChange={e =>
                updateReport(
                  'next_service_date',
                  e.target.value
                )
              }
            />
          </label>

          <button
            type="button"
            style={{
              ...buttonStyle,
              opacity: saving ? 0.6 : 1
            }}
            disabled={saving}
            onClick={saveReport}
          >
            {saving
              ? 'Saving...'
              : 'Save Report / रिपोर्ट सेव्ह करा'}
          </button>

          {message && (
            <p
              role="status"
              style={{
                color: error ? '#b91c1c' : '#15803d',
                fontWeight: 600
              }}
            >
              {message}
            </p>
          )}

          <p style={{ fontSize: '12px', color: '#475569' }}>
            रिपोर्ट सेव्ह केल्याने Booking पूर्ण होणार नाही.
          </p>
        </>
      )}
    </section>
  );
}
