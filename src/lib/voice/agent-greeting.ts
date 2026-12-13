/** "Good morning/afternoon/evening" by the shop's clock (Asia/Dhaka), for the agent's first words. */
export function agentGreeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dhaka', hour: '2-digit', hourCycle: 'h23' }).format(now));
  const part = hour >= 5 && hour < 12 ? 'Good morning' : hour >= 12 && hour < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}! What would you like to check in the shop?`;
}
