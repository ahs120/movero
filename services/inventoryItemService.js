'use strict';

const InventoryItem = require('../models/InventoryItem');
const Product = require('../models/Product');
const AppError = require('../utils/AppError');
const logger = require('../config/logger');
const fsp = require('fs').promises;
const path = require('path');

const ITEM_UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'items');
const PRODUCT_UPLOAD_DIR = path.join(__dirname, '..', 'public', 'uploads', 'products');

const safeDeleteItemImage = async (relativePath) => {
  if (!relativePath) return;
  const filename = path.basename(relativePath);
  const resolved = path.resolve(ITEM_UPLOAD_DIR, filename);
  if (resolved.startsWith(ITEM_UPLOAD_DIR)) {
    try {
      await fsp.unlink(resolved);
    } catch (err) {
      if (err.code !== 'ENOENT') logger.warn('safeDeleteItemImage error:', { error: err.message });
    }
  }
};

const safeDeleteProductImage = async (relativePath) => {
  if (!relativePath) return;
  const filename = path.basename(relativePath);
  const resolved = path.resolve(PRODUCT_UPLOAD_DIR, filename);
  if (resolved.startsWith(PRODUCT_UPLOAD_DIR)) {
    try {
      await fsp.unlink(resolved);
    } catch (err) {
      if (err.code !== 'ENOENT') logger.warn('safeDeleteProductImage error:', { error: err.message });
    }
  }
};

const createInventoryItem = async ({ name, season, gender, imagePath }) => {
  return await InventoryItem.create({
    name,
    season,
    gender,
    image: imagePath,
  });
};

const getInventoryItemsByGender = async (gender, page, limit = 20) => {
  const skip = (page - 1) * limit;
  const [items, total] = await Promise.all([
    InventoryItem.find({ gender })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    InventoryItem.countDocuments({ gender }),
  ]);
  return { items, total, limit };
};

const getInventoryItemById = async (id) => {
  return await InventoryItem.findById(id).lean();
};

const updateInventoryItem = async (id, updateData) => {
  const item = await InventoryItem.findById(id);
  if (!item) return null;

  if (updateData.imagePath) {
    await safeDeleteItemImage(item.image);
    item.image = updateData.imagePath;
  }
  
  if (updateData.name) item.name = updateData.name;
  if (updateData.season) item.season = updateData.season;
  
  await item.save();
  return item;
};

const getProductsByItemId = async (itemId) => {
  return await Product.find({ itemId })
    .sort({ createdAt: -1 })
    .lean();
};

const updateProductSizesAndLink = async (productId, itemId, sizesData) => {
  const owned = await Product.findOne({ _id: productId, itemId }).lean();
  if (!owned) {
    throw new AppError('المنتج غير موجود أو لا ينتمي لهذا الصنف.', 404, 'PRODUCT_NOT_FOUND');
  }

  const updateData = { itemId };
  
  if (sizesData) {
    let sizes = sizesData;
    if (typeof sizes === 'string') {
      try {
        sizes = JSON.parse(sizes);
      } catch (e) {
        sizes = [];
      }
    }
    if (Array.isArray(sizes)) {
      sizes = sizes.filter((s) => s && s.size);
    }
    if (!Array.isArray(sizes)) {
      throw new AppError('Invalid sizes', 400, 'INVALID_SIZES');
    }
    sizes.forEach((s) => {
      const qty = parseInt(s.quantity, 10);
      if (!s.size || isNaN(qty) || qty < 1) {
        throw new AppError('Invalid size or quantity', 400, 'INVALID_SIZE_QUANTITY');
      }
      s.quantity = qty;
    });
    updateData.sizes = sizes;
  }

  const product = await Product.findByIdAndUpdate(productId, updateData, {
    new: true,
    runValidators: true,
  }).lean();
  
  return product;
};

const deleteInventoryItem = async (id) => {
  const item = await InventoryItem.findById(id);
  if (!item) return false;

  const products = await Product.find({ itemId: item._id }).lean();
  await Promise.allSettled(
    products.map(async (product) => {
      if (product.images && product.images.length > 0) {
        await Promise.allSettled(product.images.map((imgPath) => safeDeleteProductImage(imgPath)));
      }
    })
  );

  await Product.deleteMany({ itemId: item._id });

  if (item.image) await safeDeleteItemImage(item.image);

  await item.deleteOne();
  return true;
};

module.exports = {
  safeDeleteItemImage,
  createInventoryItem,
  getInventoryItemsByGender,
  getInventoryItemById,
  updateInventoryItem,
  getProductsByItemId,
  updateProductSizesAndLink,
  deleteInventoryItem,
};
