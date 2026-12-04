import { courseRepository, type CourseRow } from '../repositories/course.repository';
import { conflict, notFound } from '../lib/errors';
import { isConstraintError } from '../db/neo4j';
import { normalizeCourseKey } from '../lib/ids';

export const courseService = {
  async listActive(instituteId: string): Promise<CourseRow[]> {
    return courseRepository.list(instituteId, { q: '', activeOnly: true });
  },

  async listAll(instituteId: string): Promise<CourseRow[]> {
    return courseRepository.list(instituteId, { q: '', activeOnly: false });
  },

  async listForAdmin(instituteId: string, q: string): Promise<CourseRow[]> {
    return courseRepository.list(instituteId, { q: q.trim().toLowerCase(), activeOnly: false });
  },

  async create(instituteId: string, name: string): Promise<CourseRow> {
    const nameKey = normalizeCourseKey(name);
    const existing = await courseRepository.findByNameKey(nameKey, instituteId);
    if (existing) {
      throw conflict(`The course "${existing.name}" already exists in this institute's catalogue`);
    }
    try {
      return await courseRepository.create(name, instituteId);
    } catch (error) {
      if (isConstraintError(error)) {
        throw conflict("A course with this name already exists in this institute's catalogue");
      }
      throw error;
    }
  },

  async update(instituteId: string, id: string, changes: { name?: string; active?: boolean }): Promise<CourseRow> {
    const course = await courseRepository.findById(id, instituteId);
    if (!course) throw notFound("We couldn't find that course.");

    if (changes.name !== undefined) {
      const nameKey = normalizeCourseKey(changes.name);
      const existing = await courseRepository.findByNameKey(nameKey, instituteId);
      if (existing && existing.id !== id) {
        throw conflict(`The course "${existing.name}" already exists in this institute's catalogue`);
      }
    }

    try {
      await courseRepository.update(id, instituteId, changes);
    } catch (error) {
      if (isConstraintError(error)) {
        throw conflict("A course with this name already exists in this institute's catalogue");
      }
      throw error;
    }

    const updated = await courseRepository.findById(id, instituteId);
    if (!updated) throw notFound("We couldn't find that course.");
    return updated;
  },

  /** Resolves a course the student picked, refusing another institute's or a hidden one. */
  async resolveForProfile(instituteId: string, id: string, alreadyChosen: string | null): Promise<CourseRow> {
    const course = await courseRepository.findById(id, instituteId);
    if (!course) throw notFound("We couldn't find that course in your institute's list.");
    // A course the institute has since hidden may stay on a profile that already
    // had it; switching to a hidden course that was not already chosen is refused.
    if (!course.active && alreadyChosen !== course.id) {
      throw conflict(`"${course.name}" is no longer offered by your institute. Choose another course.`);
    }
    return course;
  },
};
