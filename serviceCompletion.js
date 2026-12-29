export async function completeBookingWithReason(supabase, bookingId, reason) {
  const trimmed = String(reason ?? '').trim();
  if (trimmed.length < 5 || trimmed.length > 500) {
    throw new Error('कृपया 5 ते 500 अक्षरांत योग्य कारण लिहा.');
  }

  const { data, error } = await supabase.rpc('crm_complete_with_reason', {
    p_booking_id: bookingId,
    p_reason: trimmed
  });
  if (error) throw error;
  if (data !== 'completed') throw new Error('Booking completion failed');

  // Completion was confirmed by the server. A failed read must not be
  // presented as a failed completion or encourage a second submission.
  try {
    const { data: booking, error: readError } = await supabase
      .from('bookings').select('*').eq('id', bookingId).single();
    if (!readError && booking?.service_status === 'completed') {
      return { booking, refreshRequired: false };
    }
  } catch {
    // Refresh separately; the booking was already completed.
  }
  return { booking: null, refreshRequired: true };
}
