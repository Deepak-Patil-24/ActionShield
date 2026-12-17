import { getIntegrationReadiness } from '../server/src/config/env.ts';
import { checkDatabaseHealth, closePool } from '../server/src/database/pool.ts';
import { checkEmailHealth } from '../server/src/integrations/email.ts';
import { testGeminiConnection } from '../server/src/integrations/gemini.ts';
import { checkHindsightHealth, getHindsightClient, isHindsightConfigured } from '../server/src/integrations/hindsight.ts';
import { checkRedisHealth, closeRedis } from '../server/src/integrations/redis.ts';

async function main() {
  console.log('=== Reliant AI Integration Readiness Check ===');
  console.log('Config presence:', JSON.stringify(getIntegrationReadiness(), null, 2));

  const [db, redis, gemini, hindsight, email] = await Promise.all([
    checkDatabaseHealth(),
    checkRedisHealth(),
    testGeminiConnection(),
    checkHindsightHealth(),
    checkEmailHealth(),
  ]);

  console.log('\nLive Checks:');
  console.log('1. PostgreSQL:', JSON.stringify(db));
  console.log('2. Redis:', JSON.stringify(redis));
  console.log('3. Gemini API:', JSON.stringify(gemini));
  console.log('4. Hindsight Cloud:', JSON.stringify(hindsight));
  console.log('5. SMTP Email:', JSON.stringify(email));

  if (isHindsightConfigured() && hindsight.connected) {
    const bankId = `reliant_smoke_test_${Date.now()}`;
    const client = getHindsightClient();
    try {
      await client.createBank(bankId, { name: 'Reliant AI Smoke Test' });
      const retainRes = await client.retain(bankId, 'Smoke test: API gateway 502 resolved by restarting upstream pool.', {
        tags: ['smoke:test'],
      });
      const recallRes = await client.recall(bankId, 'API gateway 502');
      console.log('6. Hindsight Retain/Recall live test:', JSON.stringify({
        retainSuccess: retainRes.success,
        recallCount: recallRes.results.length,
      }));
    } catch (err) {
      console.error('6. Hindsight Retain/Recall live test failed:', err instanceof Error ? err.message : err);
    }
  } else {
    console.log('6. Hindsight Retain/Recall live test: SKIPPED (credentials not configured or unreachable)');
  }

  await closeRedis();
  await closePool();
}

main().catch(async (err) => {
  console.error('Verification script failed:', err);
  await closeRedis().catch(() => {});
  await closePool().catch(() => {});
  process.exit(1);
});
