"use strict";

const logger = require("../config/logger");
const AppError = require("../utils/AppError");
const productService = require("../services/productService");

/**
 * @desc Render the Add Product form
 * @route GET /inventory/:sectionSlug/:categorySlug/products/add
 */
const getAddProductForm = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug } = req.params;
    const data = await productService.getProductFormData(sectionSlug, categorySlug);

    if (!data) {
      return res.status(404).render("error", {
        title: "الصفحة غير موجودة",
        statusCode: 404,
        message: "القسم أو الصنف المطلوب غير موجود.",
      });
    }

    res.render("inventory/addProduct", {
      title: `Vero Admin — إضافة منتج في: ${data.item.name}`,
      description: "إضافة منتج جديد",
      admin: req.admin,
      sectionSlug: data.sectionSlug,
      sectionLabel: data.sectionLabel,
      categorySlug: data.categorySlug,
      item: data.item,
      csrfToken: res.locals.csrfToken,
      error: req.flashError || null,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc Create a new product
 * @route POST /inventory/:sectionSlug/:categorySlug/products/add
 */
const createProduct = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug } = req.params;

    await productService.createProduct({
      sectionSlug,
      categorySlug,
      files: req.files,
      body: req.body,
    });

    res.redirect(`/inventory/${sectionSlug}/${categorySlug}`);
  } catch (error) {
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      req.flashError = messages.join(" — ");
      return getAddProductForm(req, res, next);
    }
    if (error.isOperational && error.statusCode === 400) {
      req.flashError = error.message;
      return getAddProductForm(req, res, next);
    }
    next(error);
  }
};

/**
 * @desc Render the Edit Product form, pre-populated with current data
 * @route GET /inventory/:sectionSlug/:categorySlug/products/:id/edit
 */
const getEditProductForm = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug, id } = req.params;
    const data = await productService.getEditProductFormData(sectionSlug, categorySlug, id);

    if (!data) {
      return res.status(404).render("error", {
        title: "المنتج غير موجود",
        statusCode: 404,
        message: "المنتج أو الصنف المطلوب غير موجود.",
      });
    }

    res.render("inventory/editProduct", {
      title: `Vero Admin — تعديل: ${data.product.name}`,
      description: "تعديل بيانات المنتج",
      admin: req.admin,
      sectionSlug: data.sectionSlug,
      sectionLabel: data.sectionLabel,
      categorySlug: data.categorySlug,
      item: data.item,
      product: data.product,
      csrfToken: res.locals.csrfToken,
      error: req.flashError || null,
      formData: req.flashFormData || {},
    });
  } catch (error) {
    next(error);
  }
};

/**
 * @desc Update an existing product
 * @route POST /inventory/:sectionSlug/:categorySlug/products/:id/edit
 */
const updateProduct = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug, id } = req.params;

    await productService.updateProduct({
      sectionSlug,
      categorySlug,
      id,
      files: req.files,
      body: req.body,
    });

    res.redirect(`/inventory/${sectionSlug}/${categorySlug}`);
  } catch (error) {
    if (error.name === "ValidationError") {
      const messages = Object.values(error.errors).map((e) => e.message);
      req.flashError = messages.join(" — ");
      req.flashFormData = req.body;
      return getEditProductForm(req, res, next);
    }
    if (error.isOperational && error.statusCode === 400) {
      req.flashError = error.message;
      req.flashFormData = req.body;
      return getEditProductForm(req, res, next);
    }
    next(error);
  }
};

/**
 * @desc Delete a product
 * @route DELETE /inventory/:sectionSlug/:categorySlug/products/:id
 */
const deleteProduct = async (req, res, next) => {
  try {
    const { sectionSlug, categorySlug, id } = req.params;

    await productService.deleteProduct(sectionSlug, categorySlug, id);

    res.json({ success: true, message: "تم حذف المنتج بنجاح." });
  } catch (error) {
    if (error.isOperational) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    next(error);
  }
};

module.exports = {
  getAddProductForm,
  createProduct,
  getEditProductForm,
  updateProduct,
  deleteProduct,
};
