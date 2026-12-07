import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { HiringRequest, ShortlistCandidate, ShortlistPage } from '@placenet/shared';
import { emptyCriteria } from '@placenet/shared';

/**
 * The shortlist page reads the request header and the candidate rows from one
 * response. These tests pin that shape: a mismatch here used to blank the page.
 */

const candidate = (overrides: Partial<ShortlistCandidate> = {}): ShortlistCandidate => ({
  studentId: 'stu_1',
  fullName: 'Asha Verma',
  rollNumber: 'R/2026/001',
  email: 'asha@example.test',
  eligible: true,
  checks: [{ key: 'class10', label: 'Class 10', status: 'PASS', requirement: '≥ 60%', observed: '88%', detail: null }],
  reasons: [],
  ongoing: {
    courseName: 'B.Tech Computer Science',
    passingYear: 2026,
    scoreType: 'PERCENTAGE',
    scoreValue: 82,
    scoreScale: null,
    activeBacklogs: 0,
  },
  class10Percentage: 88,
  class12Percentage: 84,
  blacklistedUntil: null,
  matchedSkills: 2,
  totalSkills: 3,
  shortlisted: false,
  dispatched: false,
  ...overrides,
});

const request = (overrides: Partial<HiringRequest> = {}): HiringRequest =>
  ({
    id: 'req_1',
    title: 'Graduate hiring 2027',
    description: 'Build services',
    location: 'Bengaluru',
    employmentType: 'FULL_TIME',
    registrationUrl: 'https://example.test/apply',
    assessmentInstructions: null,
    criteria: { ...emptyCriteria(), minClass10Percentage: 60, minCourseScore: 70, courseScoreType: 'PERCENTAGE' },
    skills: [],
    status: 'APPROVED',
    recruiterId: 'rec_1',
    recruiterName: 'Northwind Systems',
    recruiterDeleted: false,
    instituteId: 'ins_1',
    instituteName: 'Northfield',
    instituteDeleted: false,
    submittedAt: '2026-10-01T00:00:00.000Z',
    reviewedAt: '2026-10-02T00:00:00.000Z',
    reviewNote: null,
    closedAt: null,
    closureRequestedBy: null,
    closureRequestedAt: null,
    shortlistCount: 0,
    dispatchedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-02T00:00:00.000Z',
    channels: [],
    ...overrides,
  }) as HiringRequest;

const page = (candidates: ShortlistCandidate[]): ShortlistPage => ({
  request: request(),
  candidates,
  eligibleCount: candidates.filter((item) => item.eligible).length,
  shortlistedCount: candidates.filter((item) => item.shortlisted).length,
  dispatchedCount: candidates.filter((item) => item.dispatched).length,
  totalStudents: candidates.length,
});

const get = vi.fn();

vi.mock('@/lib/api', () => ({
  api: {
    get: (path: string) => get(path),
    put: vi.fn(() => Promise.resolve({ count: 0 })),
    post: vi.fn(() => Promise.resolve({ dispatched: 0 })),
  },
  ApiError: class ApiError extends Error {
    status: number;
    code: string;
    fieldErrors: { path: string; message: string }[] = [];
    constructor(status: number, code: string, message: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  },
  errorMessage: (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong'),
}));

const { InstituteShortlistPage } = await import('@/pages/institute/InstituteShortlistPage');

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/institute/requests/req_1/shortlist']}>
        <Routes>
          <Route path="/institute/requests/:id/shortlist" element={<InstituteShortlistPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe('institute shortlist page', () => {
  beforeEach(() => {
    get.mockReset();
  });

  it('renders the request header and its candidates', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/institute/requests/req_1/shortlist') return Promise.resolve(page([candidate()]));
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    renderPage();

    expect(await screen.findByText(/Graduate hiring 2027/)).toBeInTheDocument();
    expect(await screen.findByText(/Northwind Systems/)).toBeInTheDocument();
    expect(await screen.findByText('Asha Verma')).toBeInTheDocument();
    expect(screen.getByText('R/2026/001 · asha@example.test')).toBeInTheDocument();
    expect(screen.getByText('82%')).toBeInTheDocument();
    expect(screen.getAllByText('Eligible').length).toBeGreaterThanOrEqual(1);
  });

  it('marks an ineligible student and shows the first reason', async () => {
    get.mockImplementation((path: string) => {
      if (path === '/institute/requests/req_1/shortlist') {
        return Promise.resolve(
          page([
            candidate({
              studentId: 'stu_2',
              fullName: 'Rohit Sharma',
              eligible: false,
              reasons: ['Class 10 percentage is below the required 60%.'],
            }),
          ]),
        );
      }
      return Promise.reject(new Error(`Unexpected request: ${path}`));
    });

    renderPage();

    expect(await screen.findByText('Rohit Sharma')).toBeInTheDocument();
    expect(screen.getByText('Not eligible')).toBeInTheDocument();
    expect(screen.getByText(/Class 10 percentage is below/)).toBeInTheDocument();
  });

  it('shows a readable error instead of a blank page when the request fails', async () => {
    get.mockImplementation(() => Promise.reject(new Error('Request not found')));

    renderPage();

    expect(await screen.findByText('Request not found')).toBeInTheDocument();
  });
});
