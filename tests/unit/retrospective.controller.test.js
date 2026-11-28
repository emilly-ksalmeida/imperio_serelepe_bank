import { jest, describe, it, expect, beforeEach } from "@jest/globals";
import RetrospectiveController from "../../src/controllers/retrospective/retrospective.controller.js";

describe("RetrospectiveController", () => {
  let service;
  let controller;
  let req;
  let res;

  beforeEach(() => {
    service = { getRetrospective: jest.fn() };
    controller = new RetrospectiveController(service);
    req = {
      dataCurrentUser: {
        id: "user-1",
        name: "Ana",
        userAccountId: { id: "acc-1" },
      },
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };
  });

  it("should call service with user identity and return 200", async () => {
    const payload = { hasActivity: false };
    service.getRetrospective.mockResolvedValue(payload);

    await controller.getRetrospective(req, res, jest.fn());

    expect(service.getRetrospective).toHaveBeenCalledWith({
      userId: "user-1",
      accountId: "acc-1",
      userName: "Ana",
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(payload);
  });
});
