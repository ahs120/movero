"use strict";

const { z } = require("zod");

// ── Auth ──────────────────────────────────────────────
const loginSchema = z.object({
  username: z.string().trim().min(1, "اسم المستخدم مطلوب").max(50),
  password: z.string().min(1, "كلمة المرور مطلوبة").max(128),
});

// ── Product ────────────────────────────────────────────
const sizeEntrySchema = z.object({
  size: z.string().trim().min(1, "المقاس مطلوب"),
  quantity: z.coerce.number().int().min(1, "الكمية يجب أن تكون أكبر من 0"),
});

const productCreateSchema = z.object({
  name: z.string().trim().min(1, "اسم المنتج مطلوب").max(200),
  description: z.string().trim().max(2000).optional(),
  price: z.coerce.number().min(0.01, "السعر مطلوب"),
  discount: z.coerce.number().min(0).max(100).optional().default(0),
  costPrice: z.coerce.number().min(0).optional().default(0),
  sizes: z.preprocess(
    (val) => (typeof val === "string" ? JSON.parse(val) : val),
    z.array(sizeEntrySchema).min(1, "مقاس واحد على الأقل مطلوب"),
  ),
});

const productUpdateSchema = productCreateSchema.partial().extend({
  imagesToRemove: z.string().optional(),
});

// ── Inventory Item ─────────────────────────────────────
const { VALID_CATEGORIES_ARRAY } = require("../services/dashboardService");

const inventoryItemSchema = z.object({
  name: z.string().trim().min(1, "اسم الصنف مطلوب").max(200),
  season: z.enum(["summer", "winter", "autumn", "spring"], {
    message: "الموسم غير صحيح",
  }),
  gender: z.enum(VALID_CATEGORIES_ARRAY, {
    message: "التصنيف غير صحيح",
  }),
});

const inventoryItemEditSchema = z.object({
  name: z.string().trim().min(1, "اسم الصنف مطلوب").max(200),
  season: z.enum(["summer", "winter", "autumn", "spring"], {
    message: "الموسم غير صحيح",
  }),
});

// ── Expense ─────────────────────────────────────────────
const expenseSchema = z.object({
  title: z.string().trim().min(1, "عنوان المصروف مطلوب").max(200),
  amount: z.coerce.number().min(0.01, "المبلغ مطلوب"),
  category: z.string().trim().max(100).optional().default("other"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "صيغة التاريخ غير صحيحة")
    .optional(),
  note: z.string().trim().max(500).optional(),
});

// ── Order Status ───────────────────────────────────────
const orderStatusSchema = z.object({
  status: z.enum([
    "pending_review",
    "pending_preparation",
    "pending_delivery",
    "completed",
    "cancelled",
  ]),
  shippingMethod: z.enum(["company", "private_courier", "pickup"]).optional(),
  driverNumber: z.string().max(20).optional(),
  shippingCost: z.coerce.number().min(0).optional(),
});

// ── Promo Code ─────────────────────────────────────────
const promoCodeCreateSchema = z.object({
  code: z.string().trim().min(1).max(50),
  discountType: z.enum(["percentage", "fixed"]),
  discountValue: z.coerce.number().min(0),
  maxUsage: z.coerce.number().int().min(1),
  expiresAt: z.string().optional(),
});

const promoCodeUpdateSchema = promoCodeCreateSchema.partial();

// ── Customer Info ──────────────────────────────────────
const customerInfoSchema = z.object({
  sessionId: z.string().min(1),
  customer: z.object({
    fullName: z.string().trim().min(2, "الاسم مطلوب").max(100),
    primaryPhone: z
      .string()
      .trim()
      .regex(/^01[0125]\d{8}$/, "رقم الموبايل غير صحيح"),
    secondaryPhone: z.string().trim().optional(),
  }),
  address: z.object({
    governorate: z.string().trim().min(1, "المحافظة مطلوبة"),
    area: z.string().trim().min(1, "المنطقة مطلوبة"),
    detailedAddress: z
      .string()
      .trim()
      .min(3, "العنوان بالتفصيل مطلوب")
      .max(300),
    buildingName: z.string().trim().min(1, "اسم المبنى مطلوب").max(100),
    floorNumber: z.string().trim().min(1, "رقم الطابق مطلوب").max(20),
    apartmentNumber: z.string().trim().min(1, "رقم الشقة مطلوب").max(20),
    landmark: z.string().trim().max(200).optional(),
    location: z.object({
      lat: z.coerce.number().min(22).max(32).nullable().optional(),
      lng: z.coerce.number().min(24).max(37).nullable().optional(),
    }).nullable().optional(),
  }),
});

// ── Cart Update ────────────────────────────────────────
const cartUpdateSchema = z.object({
  sessionId: z.string().min(1),
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        selectedSize: z.string().min(1),
        quantity: z.number().int().min(1),
      }),
    )
    .min(1, "السلة فارغة"),
});

// ── Promo Validate ─────────────────────────────────────
const promoValidateSchema = z.object({
  sessionId: z.string().min(1),
  code: z
    .string()
    .trim()
    .min(1, "كود الخصم مطلوب.")
    .max(20, "كود الخصم لا يتجاوز 20 حرف.")
    .regex(/^[A-Za-z0-9\-]+$/, "كود الخصم يحتوي على أحرف غير مسموحة."),
});

// ── Order Submit ───────────────────────────────────────
const orderSubmitSchema = z.object({
  sessionId: z.string().min(1),
  paymentMethod: z.enum([
    "cash_on_delivery",
    "instapay",
    "mobile_wallet",
    "vodafone_cash",
  ]),
});

module.exports = {
  loginSchema,
  productCreateSchema,
  productUpdateSchema,
  inventoryItemSchema,
  inventoryItemEditSchema,
  expenseSchema,
  orderStatusSchema,
  promoCodeCreateSchema,
  promoCodeUpdateSchema,
  customerInfoSchema,
  cartUpdateSchema,
  promoValidateSchema,
  orderSubmitSchema,
};
