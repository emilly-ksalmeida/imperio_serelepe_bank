import RetrospectiveService from "../../services/retrospective/retrospective.service.js";

class RetrospectiveController {
  constructor(retrospectiveService = new RetrospectiveService()) {
    this.retrospectiveService = retrospectiveService;
  }

  async getRetrospective(req, res, _next) {
    const { id, name, userAccountId } = req.dataCurrentUser;

    const result = await this.retrospectiveService.getRetrospective({
      userId: id,
      accountId: userAccountId.id,
      userName: name,
    });

    res.status(200).json(result);
  }
}

export default RetrospectiveController;
