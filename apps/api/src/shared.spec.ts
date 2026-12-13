// Vérifie que le backend lit bien le paquet partagé avec le frontend.
import { canTransition, ORDER_STATUSES } from '@mamenu/shared';

describe('paquet partagé', () => {
  it('donne au backend les mêmes statuts que le frontend', () => {
    expect(ORDER_STATUSES).toContain('waiting');
    expect(canTransition('new', 'waiting')).toBe(true);
    expect(canTransition('served', 'new')).toBe(false);
  });
});
