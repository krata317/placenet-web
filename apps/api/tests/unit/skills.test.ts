import { describe, expect, it } from 'vitest';
import { SKILL_CATALOGUE, SKILL_COUNT, isSkillId, searchSkills, skillById, skillsByIds } from '@placenet/shared';

describe('the skill catalogue', () => {
  it('is a fixed list of 200 skills', () => {
    expect(SKILL_COUNT).toBe(200);
    expect(SKILL_CATALOGUE).toHaveLength(200);
  });

  it('gives every skill a unique id and a unique name', () => {
    const ids = new Set(SKILL_CATALOGUE.map((skill) => skill.id));
    const names = new Set(SKILL_CATALOGUE.map((skill) => skill.name));
    expect(ids.size).toBe(SKILL_COUNT);
    expect(names.size).toBe(SKILL_COUNT);
  });

  it('keeps ids URL-safe, because they travel in request bodies', () => {
    for (const skill of SKILL_CATALOGUE) {
      expect(skill.id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    }
  });

  it('looks skills up by id', () => {
    expect(skillById('python-programming')?.name).toBe('Python Programming');
    expect(isSkillId('python-programming')).toBe(true);
    expect(isSkillId('not-a-real-skill')).toBe(false);
    expect(skillById('not-a-real-skill')).toBeUndefined();
  });

  it('resolves a saved selection alphabetically and drops ids it no longer knows', () => {
    const resolved = skillsByIds(['python-programming', 'retired-skill', 'sql', 'python-programming']);
    expect(resolved.map((skill) => skill.name)).toEqual(['Python Programming', 'SQL']);
  });

  it('searches by name without caring about case, and stays alphabetical', () => {
    const results = searchSkills('  PYTHON ');
    expect(results.length).toBeGreaterThan(0);
    expect(results.every((skill) => skill.name.toLowerCase().includes('python'))).toBe(true);

    const names = results.map((skill) => skill.name);
    expect([...names].sort((a, b) => a.localeCompare(b))).toEqual(names);
  });

  it('returns the whole catalogue when nothing is typed, capped by the limit', () => {
    expect(searchSkills('')).toHaveLength(SKILL_COUNT);
    expect(searchSkills('', 5)).toHaveLength(5);
  });

  it('returns nothing for a search that matches nothing', () => {
    expect(searchSkills('quantum basket weaving')).toEqual([]);
  });
});
