import { useState } from 'react';

interface Props {
  productName: string;
}

export default function ProductInquiryForm({ productName }: Props) {
  const initialMessage = `Hola, me interesa la pieza «${productName}».`;
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState(initialMessage);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setStatus(null);
    if (!name.trim() || !email.trim() || !message.trim()) {
      setStatus({ kind: 'err', text: 'Rellena nombre, email y mensaje.' });
      return;
    }
    setSending(true);
    try {
      const res = await fetch('/api/public/inquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim() || undefined,
          message: `Consulta sobre ${productName}:\n${message.trim()}`,
          type: 'product',
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? `HTTP ${res.status}`);
      }
      setStatus({ kind: 'ok', text: 'Mensaje enviado. Te respondemos por email.' });
      window.dispatchEvent(
        new CustomEvent('sablon:enquiry_submit', {
          detail: { type: 'product', product: productName },
        }),
      );
      setName('');
      setEmail('');
      setPhone('');
      setMessage(initialMessage);
    } catch (err: unknown) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Error al enviar.' });
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={sending} className="formulario">
      <div className="formulario__par">
        <div className="campo">
          <label htmlFor="inquiry-name">Nombre</label>
          <input id="inquiry-name" required autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="campo">
          <label htmlFor="inquiry-email">Email</label>
          <input
            id="inquiry-email"
            required
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
      </div>
      <div className="campo">
        <label htmlFor="inquiry-phone">Teléfono (opcional)</label>
        <input id="inquiry-phone" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </div>
      <div className="campo">
        <label htmlFor="inquiry-message">Mensaje</label>
        <textarea id="inquiry-message" required rows={3} value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>
      <div aria-live="polite">
        {status && (
          <p className={status.kind === 'ok' ? 'formulario__ok' : 'formulario__error'} role={status.kind === 'err' ? 'alert' : undefined}>
            {status.text}
          </p>
        )}
      </div>
      <button type="submit" disabled={sending} aria-busy={sending} className="btn btn-berry formulario__enviar">
        {sending && <span className="btn-spinner" aria-hidden="true" />}
        {sending ? 'Enviando…' : 'Enviar'}
      </button>
    </form>
  );
}
