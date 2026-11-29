const prisma = require('../config/database');
const { AppError } = require('../middleware/errorHandler');

/**
 * Get paginated, filtered, and sorted products
 */
const getProducts = async (query = {}) => {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(50, Math.max(1, parseInt(query.limit, 10) || 12));
  const skip = (page - 1) * limit;

  const where = {
    isActive: true,
  };

  // 1. Category Filter (by slug)
  if (query.category) {
    where.categories = {
      some: {
        category: {
          slug: query.category,
        },
      },
    };
  }

  // 2. Search Filter (Name, SKU, Fabric, Colour, Description, Category, Variant)
  if (query.search) {
    const term = query.search.trim();
    where.OR = [
      { name: { contains: term } },
      { sku: { contains: term } },
      { barcode: { contains: term } },
      { fabric: { contains: term } },
      { colour: { contains: term } },
      { description: { contains: term } },
      {
        categories: {
          some: {
            category: {
              name: { contains: term },
            },
          },
        },
      },
      {
        variants: {
          some: {
            OR: [
              { variantValue: { contains: term } },
              { variantName: { contains: term } },
              { sku: { contains: term } },
            ],
          },
        },
      },
    ];
  }

  // 3. Price Filter
  if (query.minPrice !== undefined || query.maxPrice !== undefined) {
    where.sellingPrice = {};
    if (query.minPrice !== undefined && query.minPrice !== '') {
      where.sellingPrice.gte = parseFloat(query.minPrice);
    }
    if (query.maxPrice !== undefined && query.maxPrice !== '') {
      where.sellingPrice.lte = parseFloat(query.maxPrice);
    }
  }

  // 4. Fabric Filter
  if (query.fabric) {
    const fabrics = Array.isArray(query.fabric) ? query.fabric : [query.fabric];
    where.fabric = { in: fabrics };
  }

  // 5. Colour Filter (Master product colour or variant colour)
  if (query.colour) {
    const colours = Array.isArray(query.colour) ? query.colour : [query.colour];
    where.AND = [
      ...(where.AND || []),
      {
        OR: [
          { colour: { in: colours } },
          { variants: { some: { variantValue: { in: colours }, isActive: true } } },
        ],
      },
    ];
  }

  // 6. Stock Availability Filter
  if (query.inStock === 'true' || query.inStock === true) {
    where.stockQuantity = { gt: 0 };
  }

  // 7. Flags (Featured, New Arrival, Best Seller)
  if (query.isFeatured === 'true' || query.isFeatured === true) {
    where.isFeatured = true;
  }
  if (query.isNewArrival === 'true' || query.isNewArrival === true) {
    where.isNewArrival = true;
  }
  if (query.isBestSeller === 'true' || query.isBestSeller === true) {
    where.isBestSeller = true;
  }

  // 8. Sorting
  let orderBy = { createdAt: 'desc' }; // default: newest
  if (query.sort === 'price-low') {
    orderBy = { sellingPrice: 'asc' };
  } else if (query.sort === 'price-high') {
    orderBy = { sellingPrice: 'desc' };
  } else if (query.sort === 'name-asc') {
    orderBy = { name: 'asc' };
  } else if (query.sort === 'popular') {
    orderBy = { isBestSeller: 'desc' };
  }

  // Execute query and total count in parallel
  const [products, totalCount] = await Promise.all([
    prisma.product.findMany({
      where,
      skip,
      take: limit,
      orderBy,
      include: {
        images: {
          orderBy: { displayOrder: 'asc' },
        },
        variants: {
          where: { isActive: true },
          select: {
            id: true,
            variantName: true,
            variantValue: true,
            colorCode: true,
            imageUrl: true,
            stockQuantity: true,
          },
        },
        categories: {
          include: {
            category: {
              select: { id: true, name: true, slug: true },
            },
          },
        },
        attributes: true,
      },
    }),
    prisma.product.count({ where }),
  ]);

  const totalPages = Math.ceil(totalCount / limit);

  return {
    products,
    pagination: {
      total: totalCount,
      page,
      limit,
      totalPages,
      hasNext: page < totalPages,
      hasPrev: page > 1,
    },
  };
};

/**
 * Get single product by slug with full associations
 */
const getProductBySlug = async (slug) => {
  const product = await prisma.product.findUnique({
    where: { slug },
    include: {
      images: {
        orderBy: { displayOrder: 'asc' },
      },
      categories: {
        include: {
          category: true,
        },
      },
      attributes: true,
      variants: {
        where: { isActive: true },
      },
      inventory: true,
      reviews: {
        where: { isApproved: true },
        include: {
          user: {
            select: {
              profile: {
                select: { firstName: true, lastName: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  });

  if (!product || !product.isActive) {
    throw new AppError('Product not found or currently unavailable.', 404);
  }

  // Fetch related products (same categories, same fabric, or trending sarees)
  const categoryIds = (product.categories || []).map((c) => c.categoryId).filter(Boolean);
  const excludeIds = [product.id];
  let relatedProducts = [];

  // 1. Primary: Products in any of the same categories
  if (categoryIds.length > 0) {
    relatedProducts = await prisma.product.findMany({
      where: {
        isActive: true,
        id: { notIn: excludeIds },
        categories: {
          some: { categoryId: { in: categoryIds } },
        },
      },
      take: 8,
      include: {
        images: {
          orderBy: { displayOrder: 'asc' },
        },
        categories: {
          include: { category: true },
        },
        variants: {
          where: { isActive: true },
        },
      },
    });
  }

  // 2. Secondary fallback: If fewer than 4, find products with same fabric or colour
  if (relatedProducts.length < 4) {
    const existingIds = [...excludeIds, ...relatedProducts.map((p) => p.id)];
    const fabricOrColourMatches = await prisma.product.findMany({
      where: {
        isActive: true,
        id: { notIn: existingIds },
        OR: [
          ...(product.fabric ? [{ fabric: product.fabric }] : []),
          ...(product.colour ? [{ colour: product.colour }] : []),
        ],
      },
      take: 8 - relatedProducts.length,
      include: {
        images: {
          orderBy: { displayOrder: 'asc' },
        },
        categories: {
          include: { category: true },
        },
        variants: {
          where: { isActive: true },
        },
      },
    });
    relatedProducts = [...relatedProducts, ...fabricOrColourMatches];
  }

  // 3. Final fallback: If still fewer than 4, fill with other active/featured sarees
  if (relatedProducts.length < 4) {
    const existingIds = [...excludeIds, ...relatedProducts.map((p) => p.id)];
    const generalFallbacks = await prisma.product.findMany({
      where: {
        isActive: true,
        id: { notIn: existingIds },
      },
      orderBy: [{ isFeatured: 'desc' }, { isBestSeller: 'desc' }, { createdAt: 'desc' }],
      take: 8 - relatedProducts.length,
      include: {
        images: {
          orderBy: { displayOrder: 'asc' },
        },
        categories: {
          include: { category: true },
        },
        variants: {
          where: { isActive: true },
        },
      },
    });
    relatedProducts = [...relatedProducts, ...generalFallbacks];
  }

  return { product, relatedProducts };
};

/**
 * Autocomplete / Quick Search (Instant Name, SKU, Category, and Variant match)
 */
const searchProducts = async (term, limit = 8) => {
  if (!term || !term.trim()) {
    return { products: [], categories: [], variants: [] };
  }

  const cleanTerm = term.trim();

  // 1. Search matching categories
  const categoriesRaw = await prisma.category.findMany({
    where: {
      isActive: true,
      name: { contains: cleanTerm },
    },
    take: 4,
    select: {
      id: true,
      name: true,
      slug: true,
      imageUrl: true,
      _count: {
        select: { productCategories: true },
      },
    },
  });

  const categories = categoriesRaw.map((cat) => ({
    id: cat.id,
    name: cat.name,
    slug: cat.slug,
    imageUrl: cat.imageUrl,
    _count: {
      products: cat._count?.productCategories || 0,
    },
  }));

  // 2. Search products (by SKU, name, fabric, colour, description, or category/variant match)
  const products = await prisma.product.findMany({
    where: {
      isActive: true,
      OR: [
        { sku: { contains: cleanTerm } },
        { name: { contains: cleanTerm } },
        { fabric: { contains: cleanTerm } },
        { colour: { contains: cleanTerm } },
        { description: { contains: cleanTerm } },
        {
          categories: {
            some: {
              category: {
                name: { contains: cleanTerm },
              },
            },
          },
        },
        {
          variants: {
            some: {
              OR: [
                { variantValue: { contains: cleanTerm } },
                { variantName: { contains: cleanTerm } },
                { sku: { contains: cleanTerm } },
              ],
            },
          },
        },
      ],
    },
    take: limit,
    include: {
      images: {
        orderBy: { displayOrder: 'asc' },
        take: 2,
      },
      categories: {
        include: {
          category: {
            select: { id: true, name: true, slug: true },
          },
        },
      },
      variants: {
        where: { isActive: true },
        select: {
          id: true,
          variantName: true,
          variantValue: true,
          colorCode: true,
          imageUrl: true,
          sku: true,
        },
      },
    },
  });

  // 3. Search matching color variants specifically
  const variants = await prisma.productVariant.findMany({
    where: {
      isActive: true,
      product: { isActive: true },
      OR: [
        { variantValue: { contains: cleanTerm } },
        { variantName: { contains: cleanTerm } },
        { sku: { contains: cleanTerm } },
      ],
    },
    take: 6,
    include: {
      product: {
        select: {
          id: true,
          name: true,
          slug: true,
          sellingPrice: true,
          mrp: true,
          images: {
            where: { isPrimary: true },
            take: 1,
          },
          categories: {
            include: {
              category: {
                select: { name: true, slug: true },
              },
            },
            take: 1,
          },
        },
      },
    },
  });

  return {
    products,
    categories,
    variants,
  };
};

/**
 * Get distinct filter options (available fabrics, colours, price range)
 */
const getFilterOptions = async () => {
  const [fabrics, colours, variantColours, minMaxPrice] = await Promise.all([
    prisma.product.findMany({
      where: { isActive: true, fabric: { not: null } },
      select: { fabric: true },
      distinct: ['fabric'],
    }),
    prisma.product.findMany({
      where: { isActive: true, colour: { not: null } },
      select: { colour: true },
      distinct: ['colour'],
    }),
    prisma.productVariant.findMany({
      where: { isActive: true, variantValue: { not: '' } },
      select: { variantValue: true },
      distinct: ['variantValue'],
    }),
    prisma.product.aggregate({
      where: { isActive: true },
      _min: { sellingPrice: true },
      _max: { sellingPrice: true },
    }),
  ]);

  const allColours = Array.from(
    new Set([
      ...colours.map((c) => c.colour),
      ...variantColours.map((v) => v.variantValue),
    ])
  ).filter(Boolean);

  return {
    fabrics: fabrics.map((f) => f.fabric).filter(Boolean),
    colours: allColours,
    priceRange: {
      min: minMaxPrice._min.sellingPrice || 0,
      max: minMaxPrice._max.sellingPrice || 50000,
    },
  };
};

module.exports = {
  getProducts,
  getProductBySlug,
  searchProducts,
  getFilterOptions,
};
