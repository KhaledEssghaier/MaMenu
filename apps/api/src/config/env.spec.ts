import { validateEnv } from './env.js';

describe('validateEnv', () => {
  it('applique les valeurs par défaut en développement', () => {
    const env = validateEnv({});
    expect(env.PORT).toBe(4000);
    expect(env.WEB_ORIGINS).toEqual(['http://localhost:3000']);
  });

  it('découpe la liste des adresses autorisées', () => {
    const env = validateEnv({ WEB_ORIGINS: 'https://mamenutn.netlify.app, http://localhost:3000' });
    expect(env.WEB_ORIGINS).toEqual(['https://mamenutn.netlify.app', 'http://localhost:3000']);
  });

  it('refuse de démarrer en production sans base de données', () => {
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(/obligatoires en production/);
  });

  it('refuse une adresse Supabase invalide', () => {
    expect(() => validateEnv({ SUPABASE_URL: 'pas-une-adresse' })).toThrow(/SUPABASE_URL/);
  });
});
