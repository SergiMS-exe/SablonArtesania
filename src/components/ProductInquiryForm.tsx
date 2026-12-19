import { useState } from 'react';

interface Props {
  productName: string;
}

export default function ProductInquiryForm({ productName }: Props) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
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
      setStatus({ kind: 'ok', text: '¡Mensaje enviado! Te contactaremos pronto.' });
      window.dispatchEvent(
        new CustomEvent('sablon:enquiry_submit', {
          detail: { type: 'product', product: productName },
        }),
      );
      setName('');
      setEmail('');
      setPhone('');
      setMessage('');
    } catch (err: unknown) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : 'Error al enviar.' });
    } finally {
      setSending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4" aria-busy={sending}>
      <p className="text-sm leading-relaxed text-ink-muted">
        ¿Te interesa <strong className="font-semibold text-walnut-deep">{productName}</strong>? Escríbenos y te contamos disponibilidad y opciones.
      </p>
      <div>
        <label htmlFor="inquiry-name" className="field-label">
          Nombre <span aria-hidden="true">*</span>
        </label>
        <input
          id="inquiry-name"
          required
          autoComplete="name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="field"
          placeholder="Tu nombre"
        />
      </div>
      <div>
        <label htmlFor="inquiry-email" className="field-label">
          Email <span aria-hidden="true">*</span>
        </label>
        <input
          id="inquiry-email"
          required
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="field"
          placeholder="tu@email.com"
        />
      </div>
      <div>
        <label htmlFor="inquiry-phone" className="field-label">
          Teléfono
        </label>
        <input
          id="inquiry-phone"
          type="tel"
          autoComplete="tel"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="field"
          placeholder="600 123 456"
        />
      </div>
      <div>
        <label htmlFor="inquiry-message" className="field-label">
          Mensaje <span aria-hidden="true">*</span>
        </label>
        <textarea
          id="inquiry-message"
          required
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="field resize-none"
          placeholder="Cuéntanos qué te gustaría saber..."
        />
      </div>
      <button
        type="submit"
        disabled={sending}
        aria-busy={sending}
        className="btn btn-primary w-full"
      >
        {sending && <span className="btn-spinner" aria-hidden="true" />}
        {sending ? 'Enviando…' : 'Consultar por esta pieza'}
      </button>
      {status && (
        <p
          role={status.kind === 'ok' ? 'status' : 'alert'}
          aria-live="polite"
          className={`alert ${status.kind === 'ok' ? 'alert-success' : 'alert-danger'} text-center`}
        >
          {status.text}
        </p>
      )}
    </form>
  );
}
