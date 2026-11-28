import * as Sentry from "@sentry/node";
import express from "express";
import verifyToken from "../middleware/verifyToken.js";
import verifyRole from "../middleware/verifyRole.js";

import SessionsController from "../controllers/auth/sessions.controller.js";
import UsersController from "../controllers/users/users.controller.js";
import TransactionsController from "../controllers/bank/transactions.controller.js";
import AccountBalanceController from "../controllers/bank/account-balance.controller.js";
import ProductsController from "../controllers/market/products.controller.js";
import OrdersController from "../controllers/market/orders.controller.js";
import AuthController from "../controllers/auth/auth.controller.js";
import AdminController from "../controllers/admin/admin.controller.js";
import RetrospectiveController from "../controllers/retrospective/retrospective.controller.js";

import errorHandler from "../errors/errorHandler.js";

const routes = (app) => {
  app.use(express.urlencoded({ extended: true }));
  app.use(express.json());

  const sessionsController = new SessionsController();
  const usersController = new UsersController();
  const transactionsController = new TransactionsController();
  const accountBalanceController = new AccountBalanceController();
  const authController = new AuthController();
  const productsController = new ProductsController();
  const ordersController = new OrdersController();
  const adminController = new AdminController();
  const retrospectiveController = new RetrospectiveController();

  // Auth routes
  app.post("/login", (req, res) => sessionsController.loginUser(req, res));

  app.get("/user-recovery/:currentUsername", (req, res) =>
    authController.getUserSecurityQuestion(req, res),
  );

  app.post("/reset-password", (req, res) =>
    authController.resetPassword(req, res),
  );

  // User routes
  app.post("/create-user", (req, res) => usersController.createUser(req, res));

  // Bank routes
  app.get("/balance", verifyToken, (req, res, next) =>
    accountBalanceController.getBalance(req, res, next),
  );
  app.get("/statement", verifyToken, (req, res, next) =>
    transactionsController.getStatement(req, res, next),
  );
  app.get("/retrospective", verifyToken, (req, res, next) =>
    retrospectiveController.getRetrospective(req, res, next),
  );
  app.post("/make-transfer", verifyToken, (req, res, next) =>
    transactionsController.makeTransfer(req, res, next),
  );

  // Market routes - products management
  app.get("/products", verifyToken, (req, res) =>
    productsController.getProducts(req, res),
  );
  app.post("/products", verifyToken, verifyRole(["seller"]), (req, res) =>
    productsController.createProduct(req, res),
  );
  app.get(
    "/products/seller",
    verifyToken,
    verifyRole(["seller"]),
    (req, res) => productsController.getSellerProducts(req, res),
  );
  app.patch(
    "/products/seller/:productId",
    verifyToken,
    verifyRole(["seller"]),
    (req, res) => productsController.updateProduct(req, res),
  );

  //  Market routes - orders
  app.get("/orders", verifyToken, (req, res) =>
    ordersController.listOrders(req, res),
  );
  app.get(
    "/orders/:orderId",
    verifyToken,
    verifyRole(["seller"]),
    (req, res) => ordersController.getOrder(req, res),
  );

  app.post("/orders/finalize", verifyToken, (req, res) =>
    ordersController.finalizeOrder(req, res),
  );

  app.patch(
    "/orders/delivered/:orderId",
    verifyToken,
    verifyRole(["seller"]),
    (req, res) => ordersController.markAsDelivered(req, res),
  );

  app.patch("/orders/cancelled/:orderId", verifyToken, (req, res) =>
    ordersController.markAsCancelled(req, res),
  );

  // Admin
  app.get("/admin", verifyToken, verifyRole(["admin"]), (req, res) =>
    adminController.getAllUsers(req, res),
  );
  app.patch(
    "/admin/password",
    verifyToken,
    verifyRole(["admin"]),
    (req, res) => adminController.resetPassword(req, res),
  );

  // Admin - products management
  app.get("/admin/sellers", verifyToken, verifyRole(["admin"]), (req, res) =>
    adminController.getSellers(req, res),
  );
  app.get(
    "/admin/products",
    verifyToken,
    verifyRole(["admin"]),
    (req, res) => adminController.getSellerProducts(req, res),
  );
  app.post(
    "/admin/products",
    verifyToken,
    verifyRole(["admin"]),
    (req, res) => adminController.createProduct(req, res),
  );
  app.patch(
    "/admin/products/:sellerId",
    verifyToken,
    verifyRole(["admin"]),
    (req, res) => adminController.updateProduct(req, res),
  );

  // Observability
  app.get("/debug-sentry", (_req, _res) => {
    throw new Error("Sentry funcionando");
  });

  Sentry.setupExpressErrorHandler(app);

  app.use(errorHandler);
};

export default routes;
