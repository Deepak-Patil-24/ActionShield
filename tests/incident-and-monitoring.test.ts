import { describe, expect, it } from 'vitest';
import { isValidIncidentTransition } from '../server/src/services/incidentService.ts';
import { computeNextTargetState } from '../server/src/services/monitoringService.ts';

describe('Incident lifecycle & monitoring state machines', () => {
  it('enforces valid incident state transitions', () => {
    expect(isValidIncidentTransition('detected', 'acknowledged')).toBe(true);
    expect(isValidIncidentTransition('detected', 'investigating')).toBe(true);
    expect(isValidIncidentTransition('investigating', 'mitigating')).toBe(true);
    expect(isValidIncidentTransition('mitigating', 'monitoring_recovery')).toBe(true);
    expect(isValidIncidentTransition('monitoring_recovery', 'resolved')).toBe(true);
    expect(isValidIncidentTransition('resolved', 'closed')).toBe(true);
    expect(isValidIncidentTransition('closed', 'reopened')).toBe(true);

    // Invalid jumps
    expect(isValidIncidentTransition('closed', 'resolved')).toBe(false);
    expect(isValidIncidentTransition('resolved', 'mitigating')).toBe(false);
    expect(isValidIncidentTransition('detected', 'reopened')).toBe(false);
  });

  it('applies consecutive-failure and recovery thresholds before opening incidents or resolving', () => {
    // Failure 1 of 3 -> degraded, no incident yet
    const s1 = computeNextTargetState({
      previousState: 'healthy',
      checkStatus: 'failure',
      previousFailures: 0,
      previousSuccesses: 5,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });
    expect(s1.nextState).toBe('degraded');
    expect(s1.consecutiveFailures).toBe(1);
    expect(s1.shouldOpenIncident).toBe(false);

    // Failure 3 of 3 -> down, opens incident
    const s3 = computeNextTargetState({
      previousState: 'degraded',
      checkStatus: 'failure',
      previousFailures: 2,
      previousSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });
    expect(s3.nextState).toBe('down');
    expect(s3.shouldOpenIncident).toBe(true);

    // Failure 4 while already down -> stays down, does NOT open duplicate incident
    const s4 = computeNextTargetState({
      previousState: 'down',
      checkStatus: 'failure',
      previousFailures: 3,
      previousSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });
    expect(s4.nextState).toBe('down');
    expect(s4.shouldOpenIncident).toBe(false);

    // Success 1 of 2 -> recovering, not yet healthy
    const r1 = computeNextTargetState({
      previousState: 'down',
      checkStatus: 'success',
      previousFailures: 4,
      previousSuccesses: 0,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });
    expect(r1.nextState).toBe('recovering');
    expect(r1.shouldRecordRecovery).toBe(false);

    // Success 2 of 2 -> healthy, records recovery
    const r2 = computeNextTargetState({
      previousState: 'recovering',
      checkStatus: 'success',
      previousFailures: 0,
      previousSuccesses: 1,
      failureThreshold: 3,
      recoveryThreshold: 2,
    });
    expect(r2.nextState).toBe('healthy');
    expect(r2.shouldRecordRecovery).toBe(true);
  });
});
