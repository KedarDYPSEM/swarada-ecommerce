const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');
const erpSyncService = require('./erpSyncService');

/**
 * List products for Admin (Includes purchasePrice, inventory movements, status)
 */
const listProducts = async (query = {}) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(query.limit, 10) || 15));
  const skip = (page - 1) * limit;

  const where = {};

  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { name: { contains: term } },
      { sku: { contains: term } },
      { barcode: { contains: term } },
      { fabric: { contains: term } },
    ];
  }

  if (query.category) {
    where.categories = {
      some: {
        category: {
          slug: query.category,
        },
      },
    };
  }

  if (query.status === 'active') {
    where.isActive = true;
  } else if (query.status === 'inactive') {
    where.isActive = false;
  }

  if (query.stock === 'low') {
    where.stockQuantity = { gt: 0, lte: 4 };
  } else if (query.stock === 'out') {
    where.stockQuantity = 0;
  }

  const [products, totalCount] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        images: { orderBy: { displayOrder: 'asc' } },
        variants: { orderBy: { id: 'asc' } },
        categories: { include: { category: true } },
        inventory: true,
      },
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products,
    pagination: {
      total: totalCount,
      page,
      limit,
      totalPages: Math.ceil(totalCount / limit),
    },
  };
};

/**
 * Get product by ID for admin edit
 */
const getProductById = async (id) => {
  const product = await prisma.product.findUnique({
    where: { id: parseInt(id, 10) },
    include: {
      images: { orderBy: { displayOrder: 'asc' } },
      categories: { include: { category: true } },
      attributes: true,
      variants: true,
      inventory: true,
      inventoryMovements: {
        take: 10,
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  return product;
};

/**
 * Create a new Product
 */
const createProduct = async (data, adminId) => {
  const {
    erpProductId,
    erpVariantId,
    name,
    sku,
    barcode,
    description,
    shortDescription,
    mrp,
    sellingPrice,
    purchasePrice,
    gstRate,
    fabric,
    colour,
    sareeLength,
    blouseDetails,
    washingInstructions,
    videoUrl,
    stockQuantity = 0,
    lowStockThreshold = 4,
    isFeatured = false,
    isNewArrival = true,
    isBestSeller = false,
    isActive = true,
    categoryIds = [],
    images = [],
    attributes = [],
    variants = [],
  } = data;

  const resolvedColour = colour !== undefined && colour !== null ? colour : (data.color || null);

  const initialAttributes = [...(Array.isArray(attributes) ? attributes : [])];
  if (data.weaveType && !initialAttributes.some((a) => a.name === 'Weave Type' || a.name === 'Weave Technique')) {
    initialAttributes.push({ name: 'Weave Type', value: data.weaveType.trim() });
  }
  if (data.zariType && !initialAttributes.some((a) => a.name === 'Zari Quality' || a.name === 'Zari Type')) {
    initialAttributes.push({ name: 'Zari Quality', value: data.zariType.trim() });
  }
  if (data.occasion && !initialAttributes.some((a) => a.name === 'Occasion')) {
    initialAttributes.push({ name: 'Occasion', value: data.occasion.trim() });
  }

  // Verify unique SKU
  const existingSku = await prisma.product.findUnique({ where: { sku: sku.trim() } });
  if (existingSku) {
    throw new AppError(`Product SKU "${sku}" already exists. SKU must be unique.`, 400);
  }

  // Sanitize and check unique barcode if provided
  const cleanBarcode = barcode && barcode.trim() !== '' ? barcode.trim() : null;
  if (cleanBarcode) {
    const existingBarcode = await prisma.product.findUnique({ where: { barcode: cleanBarcode } });
    if (existingBarcode) {
      throw new AppError(`Barcode "${cleanBarcode}" is already in use by product "${existingBarcode.name}".`, 400);
    }
  }

  const slug = name
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/\s+/g, '-')
    .substring(0, 100) + `-${Date.now().toString(36)}`;

  const validVariants = (variants || []).filter(
    (v) => (v.variantValue && v.variantValue.trim()) || (v.colorName && v.colorName.trim()) || v.imageUrl
  );
  // Product quantity is equal to sum of variant quantity
  const numStock = validVariants.length > 0
    ? validVariants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0)
    : (parseInt(stockQuantity, 10) || 0);

  const parsedSellingPrice = parseFloat(sellingPrice);
  if (isNaN(parsedSellingPrice)) {
    throw new AppError('Selling price must be a valid number.', 400);
  }

  const parsedMrp = mrp !== undefined && mrp !== null && mrp !== '' && !isNaN(parseFloat(mrp))
    ? parseFloat(mrp)
    : parsedSellingPrice;

  const parsedPurchasePrice = purchasePrice !== undefined && purchasePrice !== null && purchasePrice !== '' && !isNaN(parseFloat(purchasePrice))
    ? parseFloat(purchasePrice)
    : null;

  const parsedGstRate = gstRate !== undefined && gstRate !== null && gstRate !== '' && !isNaN(parseFloat(gstRate))
    ? parseFloat(gstRate)
    : 5.0;

  const validCategoryIds = (Array.isArray(categoryIds) ? categoryIds : [])
    .map((id) => parseInt(id, 10))
    .filter((id) => !isNaN(id) && id > 0);

  const validImages = (Array.isArray(images) ? images : [])
    .filter((img) => img && (typeof img === 'string' ? img.trim() : (img.url && img.url.trim())))
    .map((img, idx) => ({
      url: typeof img === 'string' ? img.trim() : img.url.trim(),
      altText: typeof img === 'string' ? name : img.altText || name,
      displayOrder: idx + 1,
      isPrimary: idx === 0,
    }));

  const cleanErpProductId = erpProductId !== undefined && erpProductId !== null && String(erpProductId).trim() !== '' ? String(erpProductId).trim() : null;
  const cleanErpVariantId = erpVariantId !== undefined && erpVariantId !== null && String(erpVariantId).trim() !== '' ? String(erpVariantId).trim() : null;

  const cleanAdminId = adminId ? parseInt(adminId, 10) || null : null;

  const createdProduct = prisma.$transaction(async (tx) => {
    const product = await tx.product.create({
      data: {
        erpProductId: cleanErpProductId,
        erpVariantId: cleanErpVariantId,
        name,
        slug,
        sku: sku.trim(),
        barcode: cleanBarcode,
        description: description || null,
        shortDescription: shortDescription || null,
        mrp: parsedMrp,
        sellingPrice: parsedSellingPrice,
        purchasePrice: parsedPurchasePrice,
        gstRate: parsedGstRate,
        fabric: fabric || null,
        colour: resolvedColour || null,
        sareeLength: sareeLength || null,
        blouseDetails: blouseDetails || null,
        washingInstructions: washingInstructions || null,
        videoUrl: videoUrl && videoUrl.trim() ? videoUrl.trim() : null,
        stockQuantity: numStock,
        lowStockThreshold: parseInt(lowStockThreshold, 10) || 4,
        isFeatured: Boolean(isFeatured),
        isNewArrival: Boolean(isNewArrival),
        isBestSeller: Boolean(isBestSeller),
        isActive: Boolean(isActive),
        inventory: {
          create: {
            quantity: numStock,
            reservedQuantity: 0,
            lastRestockAt: new Date(),
          },
        },
        inventoryMovements: {
          create: {
            movementType: 'STOCK_IN',
            quantity: numStock,
            balanceAfter: numStock,
            referenceType: 'INITIAL_STOCK',
            notes: 'Product created by administrator',
            createdById: cleanAdminId,
          },
        },
        categories: validCategoryIds.length > 0 ? {
          create: validCategoryIds.map((catId) => ({ categoryId: catId })),
        } : undefined,
        images: validImages.length > 0 ? {
          create: validImages,
        } : undefined,
        attributes: initialAttributes.length > 0 ? {
          create: initialAttributes.map((attr) => ({
            name: attr.name,
            value: attr.value,
          })),
        } : undefined,
        variants: validVariants.length > 0 ? {
          create: validVariants.map((v, idx) => ({
            erpProductId: v.erpProductId !== undefined && v.erpProductId !== null && String(v.erpProductId).trim() !== '' ? String(v.erpProductId).trim() : cleanErpProductId,
            erpVariantId: v.erpVariantId !== undefined && v.erpVariantId !== null && String(v.erpVariantId).trim() !== '' ? String(v.erpVariantId).trim() : null,
            variantName: v.variantName || 'Color',
            variantValue: (v.variantValue || v.colorName || `Color ${idx + 1}`).trim(),
            colorCode: v.colorCode || null,
            imageUrl: v.imageUrl || null,
            sku: (v.sku && v.sku.trim()) || `${sku.trim()}-CLR${idx + 1}`,
            barcode: v.barcode && String(v.barcode).trim() !== '' ? String(v.barcode).trim() : null,
            priceAdjustment: v.priceAdjustment ? parseFloat(v.priceAdjustment) : 0.00,
            stockQuantity: v.stockQuantity !== undefined ? parseInt(v.stockQuantity, 10) || 0 : numStock,
            isActive: v.isActive !== undefined ? Boolean(v.isActive) : true,
          })),
        } : undefined,
      },
      include: {
        images: true,
        categories: { include: { category: true } },
        variants: true,
      },
    });

    return product;
  });

  const result = await createdProduct;
  await erpSyncService.upsertVariantsToErp(result);
  return result;
};

/**
 * Update product
 */
const updateProduct = async (id, data, adminId) => {
  const productId = parseInt(id, 10);
  const existing = await prisma.product.findUnique({ where: { id: productId } });
  if (!existing) {
    throw new AppError('Product not found.', 404);
  }

  const {
    erpProductId,
    erpVariantId,
    name,
    sku,
    barcode,
    description,
    shortDescription,
    mrp,
    sellingPrice,
    purchasePrice,
    gstRate,
    fabric,
    colour,
    sareeLength,
    blouseDetails,
    washingInstructions,
    videoUrl,
    stockQuantity,
    lowStockThreshold,
    isFeatured,
    isNewArrival,
    isBestSeller,
    isActive,
    categoryIds,
    images,
    variants,
    attributes,
  } = data;

  const resolvedUpdateColour =
    colour !== undefined ? colour : data.color !== undefined ? data.color : undefined;

  if (sku && sku !== existing.sku) {
    const duplicate = await prisma.product.findUnique({ where: { sku: sku.trim() } });
    if (duplicate) {
      throw new AppError(`SKU "${sku}" is already in use by another saree.`, 400);
    }
  }

  // Sanitize and check unique barcode if provided
  const cleanBarcode = barcode !== undefined ? (barcode && barcode.trim() !== '' ? barcode.trim() : null) : undefined;
  if (cleanBarcode) {
    const duplicateBarcode = await prisma.product.findFirst({
      where: {
        barcode: cleanBarcode,
        NOT: { id: productId },
      },
    });
    if (duplicateBarcode) {
      throw new AppError(`Barcode "${cleanBarcode}" is already in use by product "${duplicateBarcode.name}".`, 400);
    }
  }

  const updatedProduct = prisma.$transaction(async (tx) => {
    // Check if stock was adjusted manually
    if (stockQuantity !== undefined && parseInt(stockQuantity, 10) !== existing.stockQuantity) {
      const newStock = parseInt(stockQuantity, 10);
      const delta = newStock - existing.stockQuantity;

      await tx.inventoryMovement.create({
        data: {
          productId,
          movementType: delta >= 0 ? 'STOCK_IN' : 'ADJUSTMENT',
          quantity: delta,
          balanceAfter: newStock,
          referenceType: 'MANUAL_ADJUSTMENT',
          notes: `Stock updated by administrator from ${existing.stockQuantity} to ${newStock}`,
          createdById: adminId,
        },
      });

      await tx.inventory.updateMany({
        where: { productId },
        data: { quantity: newStock },
      });
    }

    // Update categories if provided
    if (categoryIds) {
      await tx.productCategory.deleteMany({ where: { productId } });
      await tx.productCategory.createMany({
        data: categoryIds.map((catId) => ({
          productId,
          categoryId: parseInt(catId, 10),
        })),
      });
    }

    // Update images if provided (including empty array when clearing cover photos)
    if (Array.isArray(images)) {
      await tx.productImage.deleteMany({ where: { productId } });
      if (images.length > 0) {
        await tx.productImage.createMany({
          data: images.map((img, idx) => ({
            productId,
            url: typeof img === 'string' ? img : img.url,
            altText: typeof img === 'string' ? name || existing.name : img.altText,
            displayOrder: idx + 1,
            isPrimary: idx === 0,
          })),
        });
      }
    }

    let finalStockQuantity = stockQuantity !== undefined ? parseInt(stockQuantity, 10) : existing.stockQuantity;

    // Update variants if provided (upserting to preserve IDs and prevent breaking cart items)
    if (variants !== undefined) {
      if (Array.isArray(variants)) {
        const validVariants = variants.filter(
          (v) => (v && ((v.variantValue && v.variantValue.trim()) || (v.colorName && v.colorName.trim()) || v.imageUrl))
        );

        if (validVariants.length === 0) {
          await tx.productVariant.deleteMany({ where: { productId } });
        } else {
          // Product quantity is equal to sum of variant quantity
          finalStockQuantity = validVariants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0);

          const baseSku = (sku ? sku.trim() : existing.sku) || `SW${productId}`;
          const existingVariants = await tx.productVariant.findMany({
            where: { productId },
            select: { id: true },
          });
          const existingIds = existingVariants.map((ev) => ev.id);
          const incomingIds = validVariants.filter((v) => v.id).map((v) => parseInt(v.id, 10));
          const toDelete = existingIds.filter((id) => !incomingIds.includes(id));

          if (toDelete.length > 0) {
            await tx.productVariant.deleteMany({
              where: { id: { in: toDelete } },
            });
          }

          for (let idx = 0; idx < validVariants.length; idx++) {
            const v = validVariants[idx];
            const variantData = {
              productId,
              erpProductId: v.erpProductId !== undefined
                ? (v.erpProductId && String(v.erpProductId).trim() !== '' ? String(v.erpProductId).trim() : null)
                : (erpProductId !== undefined ? (erpProductId && String(erpProductId).trim() !== '' ? String(erpProductId).trim() : null) : existing.erpProductId),
              erpVariantId: v.erpVariantId !== undefined
                ? (v.erpVariantId && String(v.erpVariantId).trim() !== '' ? String(v.erpVariantId).trim() : null)
                : undefined,
              variantName: v.variantName || 'Color',
              variantValue: (v.variantValue || v.colorName || `Color ${idx + 1}`).trim(),
              colorCode: v.colorCode || null,
              imageUrl: v.imageUrl || null,
              sku: (v.sku && v.sku.trim()) || `${baseSku}-CLR${idx + 1}-${Date.now().toString(36).slice(-3)}`,
              barcode: v.barcode !== undefined
                ? (v.barcode && String(v.barcode).trim() !== '' ? String(v.barcode).trim() : null)
                : undefined,
              priceAdjustment: v.priceAdjustment ? parseFloat(v.priceAdjustment) : 0.00,
              stockQuantity: parseInt(v.stockQuantity, 10) || 0,
              isActive: v.isActive !== undefined ? Boolean(v.isActive) : true,
            };

            if (v.id && existingIds.includes(parseInt(v.id, 10))) {
              await tx.productVariant.update({
                where: { id: parseInt(v.id, 10) },
                data: variantData,
              });
            } else {
              await tx.productVariant.create({
                data: variantData,
              });
            }
          }
        }
      }
    }

    // Update attributes if provided
    const incomingAttributes = Array.isArray(attributes) ? [...attributes] : [];
    if (data.weaveType && !incomingAttributes.some((a) => a.name === 'Weave Type' || a.name === 'Weave Technique')) {
      incomingAttributes.push({ name: 'Weave Type', value: data.weaveType.trim() });
    }
    if (data.zariType && !incomingAttributes.some((a) => a.name === 'Zari Quality' || a.name === 'Zari Type')) {
      incomingAttributes.push({ name: 'Zari Quality', value: data.zariType.trim() });
    }
    if (data.occasion && !incomingAttributes.some((a) => a.name === 'Occasion')) {
      incomingAttributes.push({ name: 'Occasion', value: data.occasion.trim() });
    }

    if (attributes !== undefined || incomingAttributes.length > 0) {
      await tx.productAttribute.deleteMany({ where: { productId } });
      if (incomingAttributes.length > 0) {
        await tx.productAttribute.createMany({
          data: incomingAttributes
            .filter((a) => a && a.name && a.value)
            .map((attr) => ({
              productId,
              name: attr.name.trim(),
              value: attr.value.trim(),
            })),
        });
      }
    }

    const updated = await tx.product.update({
      where: { id: productId },
      data: {
        erpProductId: erpProductId !== undefined ? (erpProductId && String(erpProductId).trim() !== '' ? String(erpProductId).trim() : null) : undefined,
        erpVariantId: erpVariantId !== undefined ? (erpVariantId && String(erpVariantId).trim() !== '' ? String(erpVariantId).trim() : null) : undefined,
        name: name !== undefined ? name : undefined,
        sku: sku ? sku.trim() : undefined,
        barcode: cleanBarcode,
        description: description !== undefined ? description : undefined,
        shortDescription: shortDescription !== undefined ? shortDescription : undefined,
        mrp: mrp !== undefined ? parseFloat(mrp) : undefined,
        sellingPrice: sellingPrice !== undefined ? parseFloat(sellingPrice) : undefined,
        purchasePrice: purchasePrice !== undefined ? parseFloat(purchasePrice) : undefined,
        gstRate: gstRate !== undefined ? parseFloat(gstRate) : undefined,
        fabric: fabric !== undefined ? fabric : undefined,
        colour: resolvedUpdateColour !== undefined ? resolvedUpdateColour : undefined,
        sareeLength: sareeLength !== undefined ? sareeLength : undefined,
        blouseDetails: blouseDetails !== undefined ? blouseDetails : undefined,
        washingInstructions: washingInstructions !== undefined ? washingInstructions : undefined,
        videoUrl: videoUrl !== undefined ? (videoUrl && videoUrl.trim() ? videoUrl.trim() : null) : undefined,
        stockQuantity: finalStockQuantity,
        lowStockThreshold: lowStockThreshold !== undefined ? parseInt(lowStockThreshold, 10) : undefined,
        isFeatured: isFeatured !== undefined ? Boolean(isFeatured) : undefined,
        isNewArrival: isNewArrival !== undefined ? Boolean(isNewArrival) : undefined,
        isBestSeller: isBestSeller !== undefined ? Boolean(isBestSeller) : undefined,
        isActive: isActive !== undefined ? Boolean(isActive) : undefined,
      },
      include: {
        images: true,
        categories: { include: { category: true } },
        attributes: true,
        variants: true,
      },
    });

    await tx.inventory.updateMany({
      where: { productId },
      data: { quantity: finalStockQuantity },
    });

    return updated;
  });

  const result = await updatedProduct;
  await erpSyncService.upsertVariantsToErp(result);
  return result;
};

/**
 * Delete product (Clean cascading delete with order protection)
 */
const deleteProduct = async (id) => {
  const productId = parseInt(id, 10);

  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: {
      _count: {
        select: { orderItems: true },
      },
    },
  });

  if (!product) {
    throw new AppError('Product not found.', 404);
  }

  // If product is linked to completed/historical orders, deactivate to preserve order records
  if (product._count.orderItems > 0) {
    await prisma.product.update({
      where: { id: productId },
      data: { isActive: false },
    });
    return {
      message: 'Product is linked to customer orders/sales history. It has been deactivated and removed from the active storefront catalog.',
      softDeleted: true,
    };
  }

  // Clean cascading deletion of child rows in a single atomic transaction
  try {
    return await prisma.$transaction(async (tx) => {
      // 1. Delete cart & wishlist references
      await tx.cartItem.deleteMany({ where: { productId } });
      await tx.wishlistItem.deleteMany({ where: { productId } });

      // 2. Delete coupon associations & reviews
      await tx.couponProduct.deleteMany({ where: { productId } });
      await tx.productReview.deleteMany({ where: { productId } });

      // 3. Delete inventory movements & inventory record
      await tx.inventoryMovement.deleteMany({ where: { productId } });
      await tx.inventory.deleteMany({ where: { productId } });

      // 4. Delete product categories, images, attributes, and variants
      await tx.productCategory.deleteMany({ where: { productId } });
      await tx.productImage.deleteMany({ where: { productId } });
      await tx.productAttribute.deleteMany({ where: { productId } });
      await tx.productVariant.deleteMany({ where: { productId } });

      // 5. Delete the product itself
      const deleted = await tx.product.delete({
        where: { id: productId },
      });

      return {
        message: 'Product deleted permanently from database.',
        deleted,
      };
    });
  } catch (err) {
    // If foreign key constraint prevents hard deletion, safely deactivate and hide from catalog
    if (err.code === 'P2003') {
      await prisma.product.update({
        where: { id: productId },
        data: { isActive: false },
      });
      return {
        message: 'Product has linked history. It has been safely deactivated and removed from storefront catalog.',
        softDeleted: true,
      };
    }
    throw err;
  }
};

/**
 * Duplicate an existing product
 */
const duplicateProduct = async (id, adminId) => {
  const original = await getProductById(id);

  const newSku = `${original.sku}-COPY-${Math.floor(Math.random() * 1000)}`;
  const newName = `${original.name} (Copy)`;

  return createProduct(
    {
      name: newName,
      sku: newSku,
      barcode: null,
      description: original.description,
      shortDescription: original.shortDescription,
      mrp: original.mrp,
      sellingPrice: original.sellingPrice,
      purchasePrice: original.purchasePrice,
      gstRate: original.gstRate,
      fabric: original.fabric,
      colour: original.colour,
      sareeLength: original.sareeLength,
      blouseDetails: original.blouseDetails,
      washingInstructions: original.washingInstructions,
      stockQuantity: original.stockQuantity,
      lowStockThreshold: original.lowStockThreshold,
      isFeatured: false,
      isNewArrival: true,
      isBestSeller: false,
      isActive: false, // Start as draft/inactive
      categoryIds: original.categories.map((c) => c.categoryId),
      images: original.images.map((img) => img.url),
      attributes: original.attributes.map((a) => ({ name: a.name, value: a.value })),
    },
    adminId
  );
};

/**
 * Remove auto-added Pure Handloom badges & Handloom Certified spec rows from all products
 */
const clearAutoHandloomTags = async () => {
  const deletedHandloomSpecs = await prisma.productAttribute.deleteMany({
    where: { name: 'Handloom Certified' },
  });

  const deletedBadgeLabels = await prisma.productAttribute.deleteMany({
    where: {
      name: 'Badge Label',
      value: { contains: 'Pure Handloom' },
    },
  });

  const customBadgeAttrs = await prisma.productAttribute.findMany({
    where: { name: 'Custom Badges' },
  });

  let updatedCustomBadges = 0;
  for (const attr of customBadgeAttrs) {
    try {
      const arr = JSON.parse(attr.value);
      if (!Array.isArray(arr)) continue;
      const filtered = arr.filter((b) => !String(b).toLowerCase().includes('pure handloom'));
      if (filtered.length !== arr.length) {
        if (filtered.length === 0) {
          await prisma.productAttribute.delete({ where: { id: attr.id } });
        } else {
          await prisma.productAttribute.update({
            where: { id: attr.id },
            data: { value: JSON.stringify(filtered) },
          });
        }
        updatedCustomBadges++;
      }
    } catch {}
  }

  return {
    removedHandloomSpecs: deletedHandloomSpecs.count,
    removedBadgeLabels: deletedBadgeLabels.count,
    updatedCustomBadges,
  };
};

module.exports = {
  listProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  duplicateProduct,
  clearAutoHandloomTags,
};
