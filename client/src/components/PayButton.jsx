import { useState } from 'react';
import { useSelector } from 'react-redux';
import { CreditCard, FlaskConical } from 'lucide-react';
import { useCreateOrderMutation, useVerifyPaymentMutation } from '../app/apiSlice.js';
import { Modal, ErrorBox } from './ui.jsx';
import { errMsg, fmtINR } from '../utils/format.js';

let scriptPromise;
function loadRazorpay() {
  if (window.Razorpay) return Promise.resolve(true);
  if (!scriptPromise) {
    scriptPromise = new Promise((resolve) => {
      const s = document.createElement('script');
      s.src = 'https://checkout.razorpay.com/v1/checkout.js';
      s.onload = () => resolve(true);
      s.onerror = () => { scriptPromise = null; resolve(false); };
      document.body.appendChild(s);
    });
  }
  return scriptPromise;
}

/**
 * Razorpay Checkout. The server creates the order and recomputes the amount;
 * the browser only ever sees the public key id. In simulated mode (no keys on the
 * server) a test dialog replaces the real checkout and uses the server's simulated signature.
 */
export default function PayButton({ booking, label, onPaid, className = 'btn-primary' }) {
  const user = useSelector((s) => s.auth.user);
  const [createOrder, { isLoading }] = useCreateOrderMutation();
  const [verify, { isLoading: verifying }] = useVerifyPaymentMutation();
  const [sim, setSim] = useState(null);
  const [error, setError] = useState('');

  const finish = async (payload) => {
    try {
      const res = await verify({ bookingId: booking._id, ...payload }).unwrap();
      setSim(null);
      onPaid?.(res);
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const start = async () => {
    setError('');
    try {
      const order = await createOrder(booking._id).unwrap();
      if (order.simulated) return setSim(order);

      const ok = await loadRazorpay();
      if (!ok) return setError('Could not load Razorpay Checkout. Check your connection.');
      const rzp = new window.Razorpay({
        key: order.keyId,
        amount: order.amountPaise,
        currency: order.currency,
        order_id: order.orderId,
        name: 'FleetIQ',
        description: `Booking ${order.bookingReference}`,
        prefill: { name: user?.name, email: user?.email },
        theme: { color: '#0b0f14' },
        handler: (r) => finish({ razorpay_order_id: r.razorpay_order_id, razorpay_payment_id: r.razorpay_payment_id, razorpay_signature: r.razorpay_signature }),
      });
      rzp.on('payment.failed', (r) => setError(r.error?.description || 'Payment failed'));
      rzp.open();
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const simulatePay = () =>
    finish({
      razorpay_order_id: sim.orderId,
      razorpay_payment_id: `pay_SIM${Math.random().toString(16).slice(2, 16)}`,
      razorpay_signature: 'simulated_signature',
    });

  return (
    <>
      <button className={className} onClick={start} disabled={isLoading || verifying}>
        <CreditCard className="h-4 w-4" /> {isLoading ? 'Preparing...' : label || 'Pay now'}
      </button>
      {error && <div className="mt-2"><ErrorBox>{error}</ErrorBox></div>}
      <Modal open={!!sim} onClose={() => setSim(null)} title="Test mode payment">
        {sim && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
              <FlaskConical className="mt-0.5 h-4 w-4 shrink-0" />
              Razorpay keys are not configured on the server, so this is a simulated checkout. No real money moves.
            </div>
            <div className="text-center">
              <div className="text-xs uppercase tracking-wide text-slate-500">Amount</div>
              <div className="text-3xl font-extrabold">{fmtINR(sim.amountPaise / 100)}</div>
              <div className="text-xs text-slate-500">Order {sim.orderId}</div>
            </div>
            <div className="flex gap-2">
              <button className="btn-primary flex-1" onClick={simulatePay} disabled={verifying}>{verifying ? 'Verifying...' : 'Simulate successful payment'}</button>
              <button className="btn-ghost" onClick={() => setSim(null)}>Cancel</button>
            </div>
          </div>
        )}
      </Modal>
    </>
  );
}
