
Pipeline Service
      |
      | Domain mutation + OutboxEvent
      | (same PostgreSQL transaction)
      v
  Outbox Publisher
      |
      v
  Event Dispatcher
      |
      v
   BullMQ Queue
      |
      v
 Event Delivery Worker
      |
      v
Pipeline Subscribers
      |
      +---- PIPELINE_CREATED
      |          |
      |          v
      |     CREATED Activity
      |
      +---- PIPELINE_UPDATED
      |          |
      |          v
      |     UPDATED Activity
      |
      +---- PIPELINE_DELETED
                 |
                 v
            DELETED Activity
