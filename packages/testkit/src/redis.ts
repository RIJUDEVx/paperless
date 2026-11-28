import { RedisContainer } from "@testcontainers/redis";
import type { StartedRedisContainer } from "@testcontainers/redis";

export interface TestRedis {
	url: string;
	container: StartedRedisContainer;
	stop: () => Promise<void>;
}

// The Redis compose runs, with the same eviction policy, so queue keys are never evicted.
export async function startRedis(): Promise<TestRedis> {
	const container = await new RedisContainer("redis:7-alpine")
		.withCommand(["redis-server", "--maxmemory-policy", "noeviction"])
		.start();

	return {
		url: container.getConnectionUrl(),
		container,
		stop: async () => {
			await container.stop();
		},
	};
}
