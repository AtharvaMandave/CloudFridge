export type ConsumerClassification =
  'declared_consumer' | 'undeclared_consumer' | 'unregistered_consumer';

export interface ConsumerAnalyticsBucket {
  consumerId: string;
  requestCount: number;
  errorCount: number;
  lastSeenAt: Date | null;
  methods: string[];
  endpoints: string[];
}

export interface ClassifiedConsumerMetric extends ConsumerAnalyticsBucket {
  classification: ConsumerClassification;
  isRegisteredService: boolean;
  hasDeclaredDependency: boolean;
  consumerName: string | null;
  explanation: string;
}

/**
 * Classifies observed runtime consumers of `targetServiceId` into:
 *   - `declared_consumer`: registered service that declares a dependency on `targetServiceId`.
 *   - `undeclared_consumer`: registered service observed calling `targetServiceId` without a declared dependency edge.
 *   - `unregistered_consumer`: unknown/unregistered caller not present in the service catalog.
 */
export function classifyRuntimeConsumers(
  targetServiceId: string,
  consumerBuckets: readonly ConsumerAnalyticsBucket[],
  registeredServicesById: ReadonlyMap<string, { name?: string }>,
  declaredConsumerIds: ReadonlySet<string>,
): {
  consumers: ClassifiedConsumerMetric[];
  unregisteredConsumers: ClassifiedConsumerMetric[];
  undeclaredConsumers: ClassifiedConsumerMetric[];
  declaredConsumers: ClassifiedConsumerMetric[];
} {
  const consumers: ClassifiedConsumerMetric[] = [];
  const unregisteredConsumers: ClassifiedConsumerMetric[] = [];
  const undeclaredConsumers: ClassifiedConsumerMetric[] = [];
  const declaredConsumers: ClassifiedConsumerMetric[] = [];

  for (const bucket of consumerBuckets) {
    const consumerId = bucket.consumerId;
    const serviceInfo = registeredServicesById.get(consumerId);
    const isRegisteredService = Boolean(serviceInfo);
    const hasDeclaredDependency = declaredConsumerIds.has(consumerId);

    let classification: ConsumerClassification;
    let explanation: string;

    if (!isRegisteredService) {
      classification = 'unregistered_consumer';
      explanation = `Consumer "${consumerId}" sent ${bucket.requestCount} request(s) to "${targetServiceId}" but is not registered in the service catalog.`;
    } else if (!hasDeclaredDependency) {
      classification = 'undeclared_consumer';
      explanation = `Registered service "${consumerId}" sent ${bucket.requestCount} request(s) to "${targetServiceId}" without a declared dependency edge.`;
    } else {
      classification = 'declared_consumer';
      explanation = `Registered service "${consumerId}" has a declared dependency on "${targetServiceId}" and sent ${bucket.requestCount} request(s).`;
    }

    const classified: ClassifiedConsumerMetric = {
      ...bucket,
      classification,
      isRegisteredService,
      hasDeclaredDependency,
      consumerName: serviceInfo?.name ?? null,
      explanation,
    };

    consumers.push(classified);
    if (classification === 'unregistered_consumer') {
      unregisteredConsumers.push(classified);
    } else if (classification === 'undeclared_consumer') {
      undeclaredConsumers.push(classified);
    } else {
      declaredConsumers.push(classified);
    }
  }

  return {
    consumers,
    unregisteredConsumers,
    undeclaredConsumers,
    declaredConsumers,
  };
}
