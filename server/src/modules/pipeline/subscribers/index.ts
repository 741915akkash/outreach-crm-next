import { subscriberRegistry } from '@server/shared/events/subscribers/index.js';

import { pipelineCreatedSubscriber } from './pipeline-created.subscriber.js';
import { pipelineUpdatedSubscriber } from './pipeline-updated.subscriber.js';
import { pipelineDeletedSubscriber } from './pipeline-deleted.subscriber.js';

export { pipelineCreatedSubscriber, pipelineUpdatedSubscriber, pipelineDeletedSubscriber };

/**
 * Registers pipeline module event subscribers.
 */
export function registerPipelineSubscribers(): void {
  subscriberRegistry.register(pipelineCreatedSubscriber);
  subscriberRegistry.register(pipelineUpdatedSubscriber);
  subscriberRegistry.register(pipelineDeletedSubscriber);
}
