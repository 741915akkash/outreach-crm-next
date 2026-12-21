import Stripe from 'stripe';

import { getStripeSecretKey } from './stripe-config.js';

let stripeClient: Stripe | undefined;

export function getStripeClient(): Stripe {
  if (!stripeClient) {
    stripeClient = new Stripe(getStripeSecretKey());
  }

  return stripeClient;
}
