// backend/tests/controllers/attendanceAnnualController.test.js
import { jest, describe, test, expect, beforeEach } from "@jest/globals";

const mockGetAnnualAttendanceSummary = jest.fn();
const mockCreateExportJob = jest.fn();

await jest.unstable_mockModule("../../config/db.js", () => ({
  default: { query: jest.fn() },
}));

await jest.unstable_mockModule("../../services/attendanceService.js", () => ({
  getHistory: jest.fn(),
  updateAttendance: jest.fn(),
  getAnnualAttendanceSummary: mockGetAnnualAttendanceSummary,
}));

await jest.unstable_mockModule("../../repositories/jobRepository.js", () => ({
  createExportJob: mockCreateExportJob,
}));

await jest.unstable_mockModule("../../services/jobService.js", () => ({
  createJobService: jest.fn(),
}));

await jest.unstable_mockModule("../../services/helpers/fileHelpers.js", () => ({
  loadHolidays: jest.fn(),
}));

const { getAnnualSummary, requestAnnualExport } = await import(
  "../../controllers/attendanceController.js"
);
const { EXPORT_JOB_TYPE } = await import("../../config/jobConstants.js");

describe("attendanceController annual endpoints", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("getAnnualSummary parses userIds and returns 200 standard envelope", async () => {
    const fakeData = { year: 2026, employees: [] };
    mockGetAnnualAttendanceSummary.mockResolvedValueOnce(fakeData);

    const req = {
      query: { year: "2026", userIds: "1,2,3" },
      user: { id: 9, permissions: ["view-other-attendance"] },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();

    await getAnnualSummary(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockGetAnnualAttendanceSummary).toHaveBeenCalledWith({
      year: 2026,
      userIds: [1, 2, 3],
      requestingUser: req.user,
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Rekap absensi tahunan berhasil dimuat.",
      data: fakeData,
    });
  });

  test("requestAnnualExport enforces RBAC and queues ATTENDANCE_ANNUAL_REPORT job returning 202", async () => {
    mockCreateExportJob.mockResolvedValueOnce(77);

    const req = {
      body: { year: 2026, userIds: [1, 2], format: "csv" },
      user: { id: 15, permissions: [] },
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
    const next = jest.fn();

    await requestAnnualExport(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(mockCreateExportJob).toHaveBeenCalledWith(expect.anything(), {
      userId: 15,
      filters: {
        year: 2026,
        userIds: [15],
        format: "csv",
        exportType: EXPORT_JOB_TYPE.ATTENDANCE_ANNUAL_REPORT,
      },
      jobType: EXPORT_JOB_TYPE.ATTENDANCE_ANNUAL_REPORT,
    });
    expect(res.status).toHaveBeenCalledWith(202);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Permintaan ekspor absensi tahunan diterima. File sedang diproses.",
      data: { jobId: 77 },
      jobId: 77,
    });
  });
});
