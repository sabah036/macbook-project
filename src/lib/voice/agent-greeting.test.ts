import { describe, expect, it } from 'vitest';
import { agentGreeting } from './agent-greeting';

// Dhaka is UTC+6 all year
describe('agentGreeting', () => {
  it('follows the shop clock in Dhaka', () => {
    expect(agentGreeting(new Date('2026-12-14T03:00:00Z'))).toMatch(/^Good morning!/); // 09:00 Dhaka
    expect(agentGreeting(new Date('2026-12-14T08:30:00Z'))).toMatch(/^Good afternoon!/); // 14:30
    expect(agentGreeting(new Date('2026-12-14T13:00:00Z'))).toMatch(/^Good evening!/); // 19:00
    expect(agentGreeting(new Date('2026-12-13T20:00:00Z'))).toMatch(/^Good evening!/); // 02:00
  });
});
