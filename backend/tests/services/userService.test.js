// backend/tests/services/userService.test.js
import { jest, describe, test, expect, beforeEach } from "@jest/globals";

const mockConnection = {
  release: jest.fn(),
};

await jest.unstable_mockModule("../../config/db.js", () => ({
  default: {
    getConnection: jest.fn().mockResolvedValue(mockConnection),
  },
}));

await jest.unstable_mockModule("../../repositories/userRepository.js", () => ({
  getUserById: jest.fn(),
  updateProfile: jest.fn(),
  getUserLocations: jest.fn(),
}));

await jest.unstable_mockModule("../../repositories/systemLogRepository.js", () => ({
  createLog: jest.fn(),
}));

await jest.unstable_mockModule("../../services/locationService.js", () => ({
  getAllLocations: jest.fn(),
}));

const userRepo = await import("../../repositories/userRepository.js");
const locationService = await import("../../services/locationService.js");
const { getUserLocationsService } = await import("../../services/userService.js");

describe("userService.getUserLocationsService", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test("returns all locations automatically when roleId === 1 (Superadmin)", async () => {
    const allLocs = [
      { id: 1, code: "A19-1", purpose: "WAREHOUSE" },
      { id: 2, code: "A21-1", purpose: "WAREHOUSE" },
    ];
    locationService.getAllLocations.mockResolvedValue(allLocs);

    const result = await getUserLocationsService(1, 1);

    expect(result).toEqual(allLocs);
    expect(locationService.getAllLocations).toHaveBeenCalledTimes(1);
    expect(userRepo.getUserLocations).not.toHaveBeenCalled();
  });

  test("returns user_locations filtered by userId when roleId !== 1", async () => {
    const userLocs = [{ id: 1, code: "A19-1" }];
    userRepo.getUserLocations.mockResolvedValue(userLocs);

    const result = await getUserLocationsService(42, 2);

    expect(result).toEqual(userLocs);
    expect(userRepo.getUserLocations).toHaveBeenCalledWith(mockConnection, 42);
    expect(locationService.getAllLocations).not.toHaveBeenCalled();
    expect(mockConnection.release).toHaveBeenCalledTimes(1);
  });
});
