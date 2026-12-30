import { env } from '../config/env.ts';
import { uniqueName } from '../builders/names.ts';

export interface Delivery {
  readonly method: string;
  readonly headers: Readonly<Record<string, string | undefined>>;
  /** Exactly as sent, because the signature covers these bytes. */
  readonly body: string;
}

interface Answer {
  /** One status per delivery. The last one is repeated. */
  readonly status?: readonly number[];
  readonly delayMs?: number;
  readonly redirectTo?: string;
}

export interface WebhookEndpoint {
  /** The address for Gitea. It is valid only inside the compose network. */
  readonly url: string;
  deliveries(): Promise<Delivery[]>;
}

/** Opens an address of its own in the receiver from compose.yaml, so parallel tests do not mix. */
export function openWebhookEndpoint(answer: Answer = {}): WebhookEndpoint {
  const id = uniqueName('hook');
  const url = new URL(`http://webhook-receiver:8080/hooks/${id}`);
  if (answer.status) url.searchParams.set('status', answer.status.join(','));
  if (answer.delayMs) url.searchParams.set('delay', String(answer.delayMs));
  if (answer.redirectTo) url.searchParams.set('location', answer.redirectTo);
  return {
    url: url.href,
    async deliveries() {
      const response = await fetch(`${env.webhookReceiverUrl}/deliveries/${id}`, {
        redirect: 'error',
      });
      if (!response.ok) throw new Error(`The webhook receiver returned ${response.status}`);
      return (await response.json()) as Delivery[];
    },
  };
}
