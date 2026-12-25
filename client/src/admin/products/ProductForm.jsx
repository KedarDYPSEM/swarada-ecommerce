import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Save,
  Plus,
  Trash2,
  Image,
  Info,
  DollarSign,
  Package,
  Layers,
  Sparkles,
  Palette,
  Video,
  Database,
  Search,
  RefreshCw,
  Lock,
  CheckCircle2,
  X,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import adminService from '../../services/adminService';
import ImageUploader from '../components/ImageUploader';
import { getYouTubeVideoId, getYouTubeEmbedUrl } from '../../lib/utils';

export const ProductForm = () => {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [initialLoading, setInitialLoading] = useState(isEdit);
  const [videoUploading, setVideoUploading] = useState(false);
  const [categories, setCategories] = useState([]);
  const [error, setError] = useState(null);
  const [newLabelInput, setNewLabelInput] = useState('');
  const variantRefs = useRef([]);

  // ERP Main Inventory Picker State
  const [erpPickerOpen, setErpPickerOpen] = useState(false);
  const [erpCatalog, setErpCatalog] = useState([]);
  const [erpLoading, setErpLoading] = useState(false);
  const [erpError, setErpError] = useState('');
  const [erpSearch, setErpSearch] = useState('');
  const [bulkVariantUploading, setBulkVariantUploading] = useState(false);

  // Form State
  const [formData, setFormData] = useState({
    erpProductId: '',
    erpVariantId: '',
    erpCurrentStock: null,
    erpAvailableStock: null,
    name: '',
    slug: '',
    sku: '',
    barcode: '',
    shortDescription: '',
    description: '',
    purchasePrice: '',
    sellingPrice: '',
    mrp: '',
    gstRate: '5',
    stockQuantity: '10',
    lowStockThreshold: '3',
    fabric: '',
    color: '',
    sareeLength: '',
    blouseDetails: '',
    washingInstructions: '',
    occasion: '',
    weaveType: '',
    zariType: '',
    includesBlouse: true,
    isHandloom: false,
    handloomCertification: '',
    customLabels: [],
    isFeatured: false,
    isActive: true,
    videoUrl: '',
    categoryIds: [],
    images: [
      {
        url: '',
        altText: '',
        isPrimary: true,
        displayOrder: 0,
      },
    ],
    variants: [],
  });

  useEffect(() => {
    const loadCategories = async () => {
      try {
        const res = await adminService.getCategories();
        if (res && res.data) setCategories(res.data);
      } catch (err) {
        console.error('Failed to load categories:', err);
      }
    };

    loadCategories();
  }, []);

  useEffect(() => {
    if (isEdit) {
      const loadProduct = async () => {
        try {
          const res = await adminService.getProductById(id);
          if (res && res.data) {
            const p = res.data;
            const attrMap = {};
            (p.attributes || []).forEach((a) => {
              if (a && a.name) attrMap[a.name] = a.value;
            });

            let loadedLabels = [];
            if (attrMap['Custom Badges']) {
              try {
                const parsed = JSON.parse(attrMap['Custom Badges']);
                if (Array.isArray(parsed)) loadedLabels = parsed.filter(Boolean);
              } catch (e) {}
            }
            if (loadedLabels.length === 0) {
              (p.attributes || []).forEach((a) => {
                if (a && a.name === 'Badge Label' && a.value && !loadedLabels.includes(a.value.trim())) {
                  loadedLabels.push(a.value.trim());
                }
              });
            }

            setFormData({
              erpProductId: p.erpProductId || '',
              erpVariantId: p.erpVariantId || '',
              erpCurrentStock: p.stockQuantity ?? null,
              erpAvailableStock: p.stockQuantity ?? null,
              name: p.name || '',
              slug: p.slug || '',
              sku: p.sku || '',
              barcode: p.barcode || '',
              shortDescription: p.shortDescription || '',
              description: p.description || '',
              purchasePrice: p.purchasePrice !== null && p.purchasePrice !== undefined ? p.purchasePrice.toString() : '',
              sellingPrice: p.sellingPrice ? p.sellingPrice.toString() : '',
              mrp: p.mrp ? p.mrp.toString() : '',
              gstRate: p.gstRate ? p.gstRate.toString() : '5',
              stockQuantity: p.stockQuantity !== undefined ? p.stockQuantity.toString() : '0',
              lowStockThreshold: p.lowStockThreshold ? p.lowStockThreshold.toString() : '3',
              fabric: p.fabric || '',
              color: p.colour || p.color || '',
              sareeLength: p.sareeLength || '',
              blouseDetails: p.blouseDetails || '',
              washingInstructions: p.washingInstructions || '',
              occasion: attrMap['Occasion'] || p.occasion || '',
              weaveType: attrMap['Weave Type'] || attrMap['Weave Technique'] || p.weaveType || '',
              zariType: attrMap['Zari Quality'] || attrMap['Zari Type'] || p.zariType || '',
              includesBlouse: Boolean(p.includesBlouse),
              isHandloom: attrMap['Handloom Certified'] ? attrMap['Handloom Certified'].includes('Yes') : false,
              handloomCertification: attrMap['Handloom Certified'] || '',
              customLabels: loadedLabels,
              isFeatured: Boolean(p.isFeatured),
              isActive: Boolean(p.isActive),
              videoUrl: p.videoUrl || '',
              categoryIds: p.categories?.map((c) => c.categoryId) || [],
              images: p.images?.length > 0 ? p.images : [{ url: '', altText: '', isPrimary: true, displayOrder: 0 }],
              variants: p.variants?.map((v) => ({
                id: v.id,
                erpProductId: v.erpProductId || '',
                erpVariantId: v.erpVariantId || '',
                variantValue: v.variantValue || '',
                colorCode: v.colorCode || '#FFFFFF',
                imageUrl: v.imageUrl || '',
                stockQuantity: v.stockQuantity !== undefined ? v.stockQuantity.toString() : '10',
                sku: v.sku || '',
                barcode: v.barcode || '',
              })) || [],
            });
          }
        } catch (err) {
          setError(err.response?.data?.message || 'Failed to fetch product');
        } finally {
          setInitialLoading(false);
        }
      };
      loadProduct();
    }
  }, [id, isEdit]);

  const handleNameChange = (e) => {
    const val = e.target.value;
    if (!isEdit) {
      const generatedSlug = val
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      setFormData((prev) => ({ ...prev, name: val, slug: generatedSlug }));
    } else {
      setFormData((prev) => ({ ...prev, name: val }));
    }
  };

  const handleCategoryToggle = (catId) => {
    setFormData((prev) => {
      const exists = prev.categoryIds.includes(catId);
      return {
        ...prev,
        categoryIds: exists
          ? prev.categoryIds.filter((cid) => cid !== catId)
          : [...prev.categoryIds, catId],
      };
    });
  };

  const handleImageChange = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...prev.images];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, images: updated };
    });
  };

  const handleSetPrimaryImage = (index) => {
    setFormData((prev) => {
      const updated = prev.images.map((img, i) => ({
        ...img,
        isPrimary: i === index,
      }));
      return { ...prev, images: updated };
    });
  };

  const handleAddImage = () => {
    setFormData((prev) => ({
      ...prev,
      images: [
        ...prev.images,
        {
          url: '',
          altText: 'Product View',
          isPrimary: prev.images.length === 0,
          displayOrder: prev.images.length,
        },
      ],
    }));
  };

  const handleRemoveImage = (index) => {
    setFormData((prev) => {
      const updated = prev.images.filter((_, i) => i !== index);
      if (updated.length > 0 && !updated.some((img) => img.isPrimary)) {
        updated[0].isPrimary = true;
      }
      return { ...prev, images: updated };
    });
  };

  const handleVideoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 20 * 1024 * 1024) {
      alert('Video file size exceeds 20MB limit. Please upload a video under 20MB.');
      e.target.value = '';
      return;
    }

    setVideoUploading(true);
    try {
      const res = await adminService.uploadVideo(file);
      if (res?.data?.url) {
        setFormData((prev) => ({ ...prev, videoUrl: res.data.url }));
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to upload video');
    } finally {
      setVideoUploading(false);
      e.target.value = '';
    }
  };

  const handleAddVariant = () => {
    const newIndex = (formData.variants || []).length;
    setFormData((prev) => ({
      ...prev,
      variants: [
        ...(prev.variants || []),
        {
          variantValue: '',
          colorCode: '#FFFFFF',
          imageUrl: '',
          stockQuantity: isErpSynced ? '1' : '10',
          sku: '',
        },
      ],
    }));

    // Scroll smoothly to the newly added variant card and focus its Color Name input
    setTimeout(() => {
      const targetEl = variantRefs.current[newIndex];
      if (targetEl) {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const nameInput = targetEl.querySelector('input[type="text"]');
        if (nameInput) nameInput.focus();
      }
    }, 60);
  };

  const handleBulkVariantUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    setBulkVariantUploading(true);
    try {
      const uploadedUrls = [];
      for (let i = 0; i < files.length; i += 10) {
        const chunk = files.slice(i, i + 10);
        const res = await adminService.uploadImages(chunk);
        const urls = res?.data?.urls || (res?.data?.files || []).map((f) => f.url) || [];
        uploadedUrls.push(...urls);
      }

      if (uploadedUrls.length > 0) {
        setFormData((prev) => {
          const existing = prev.variants || [];
          const hasOnlyBlankFirst =
            existing.length === 1 && !existing[0].variantValue?.trim() && !existing[0].imageUrl;
          const baseList = hasOnlyBlankFirst ? [] : existing;
          const startIdx = baseList.length;
          const newVariants = uploadedUrls.map((url, idx) => ({
            erpProductId: prev.erpProductId || '',
            erpVariantId: '',
            variantValue: `Color ${startIdx + idx + 1}`,
            colorCode: '#FFFFFF',
            imageUrl: url,
            stockQuantity: '1',
            sku: '',
            barcode: '',
          }));
          return {
            ...prev,
            variants: [...baseList, ...newVariants],
          };
        });
      }
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to upload color photos');
    } finally {
      setBulkVariantUploading(false);
      e.target.value = '';
    }
  };

  const handleVariantChange = (index, field, value) => {
    setFormData((prev) => {
      const updated = [...(prev.variants || [])];
      updated[index] = { ...updated[index], [field]: value };
      return { ...prev, variants: updated };
    });
  };

  const handleRemoveVariant = (index) => {
    setFormData((prev) => {
      const updated = (prev.variants || []).filter((_, i) => i !== index);
      return { ...prev, variants: updated };
    });
  };

  const isErpSynced = Boolean(formData.erpProductId || formData.erpVariantId);

  const loadErpCatalog = async (force = false) => {
    if (!force && erpCatalog.length > 0) return;
    setErpLoading(true);
    setErpError('');
    try {
      const res = await adminService.getErpCatalog();
      setErpCatalog(Array.isArray(res?.data) ? res.data : []);
    } catch (err) {
      setErpError(err.response?.data?.message || err.message || 'Failed to load ERP main inventory');
    } finally {
      setErpLoading(false);
    }
  };

  const handleOpenErpPicker = () => {
    setErpPickerOpen(true);
    loadErpCatalog(false);
  };

  const filteredErpItems = React.useMemo(() => {
    const q = erpSearch.trim().toLowerCase();
    if (!q) return erpCatalog.slice(0, 60);
    return erpCatalog
      .filter(
        (it) =>
          (it.name || '').toLowerCase().includes(q) ||
          (it.variantName || '').toLowerCase().includes(q) ||
          (it.barcode || '').toLowerCase().includes(q) ||
          (it.sku || '').toLowerCase().includes(q) ||
          (it.productCode || '').toLowerCase().includes(q)
      )
      .slice(0, 60);
  }, [erpCatalog, erpSearch]);

  const handleSelectErpItem = (item, includeAllProductVariants = false) => {
    const siblingItems =
      includeAllProductVariants && item.erpProductId
        ? erpCatalog.filter((c) => c.erpProductId && c.erpProductId === item.erpProductId)
        : [item];

    const matchedCategory = item.categoryName
      ? categories.find((c) => c.name.toLowerCase() === item.categoryName.toLowerCase())
      : null;

    setFormData((prev) => {
      const nextSlug =
        !isEdit && item.name
          ? item.name
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '-')
              .replace(/^-+|-+$/g, '')
          : prev.slug;

      const mappedVariants =
        siblingItems.length > 1
          ? siblingItems.map((it) => {
              const existingMatch = (prev.variants || []).find(
                (v) =>
                  (it.erpVariantId && v.erpVariantId === it.erpVariantId) ||
                  (it.barcode && v.barcode === it.barcode) ||
                  (it.sku && v.sku === it.sku)
              );
              const avail =
                it.availableStock !== undefined && it.availableStock !== null
                  ? it.availableStock
                  : (it.currentStock ?? 0);
              return {
                id: existingMatch?.id,
                erpProductId: it.erpProductId || '',
                erpVariantId: it.erpVariantId || '',
                variantValue: it.variantName || it.name || 'Standard',
                colorCode: existingMatch?.colorCode || '#FFFFFF',
                imageUrl: existingMatch?.imageUrl || '',
                stockQuantity: String(avail),
                sku: it.sku || it.productCode || '',
                barcode: it.barcode || '',
              };
            })
          : prev.variants && prev.variants.length > 1
          ? prev.variants.map((v) => ({
              ...v,
              erpProductId: item.erpProductId || '',
              erpVariantId: '',
              barcode: '',
            }))
          : [
              {
                id: prev.variants?.[0]?.id,
                erpProductId: item.erpProductId || '',
                erpVariantId: '',
                variantValue: prev.variants?.[0]?.variantValue || '',
                colorCode: prev.variants?.[0]?.colorCode || '#FFFFFF',
                imageUrl: prev.variants?.[0]?.imageUrl || '',
                stockQuantity:
                  prev.variants?.[0]?.stockQuantity ||
                  String(
                    item.availableStock !== undefined && item.availableStock !== null
                      ? item.availableStock
                      : (item.currentStock ?? 0)
                  ),
                sku: '',
                barcode: '',
              },
            ];

      const primaryAvail =
        item.availableStock !== undefined && item.availableStock !== null
          ? item.availableStock
          : (item.currentStock ?? 0);
      const totalAvail = mappedVariants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0);

      return {
        ...prev,
        erpProductId: item.erpProductId || '',
        erpVariantId: includeAllProductVariants && siblingItems.length > 1 ? '' : (item.erpVariantId || ''),
        erpCurrentStock: item.currentStock ?? primaryAvail,
        erpAvailableStock: includeAllProductVariants && siblingItems.length > 1 ? totalAvail : primaryAvail,
        name: item.name || prev.name,
        slug: nextSlug,
        sku: (item.productCode || item.sku || prev.sku).toUpperCase(),
        barcode:
          includeAllProductVariants && siblingItems.length > 1
            ? ''
            : (item.barcode || ''),
        purchasePrice:
          !prev.purchasePrice && item.costPrice > 0 ? String(item.costPrice) : prev.purchasePrice,
        sellingPrice: item.sellingPrice !== undefined && item.sellingPrice !== null ? String(item.sellingPrice) : prev.sellingPrice,
        mrp: item.mrp !== undefined && item.mrp !== null ? String(item.mrp) : prev.mrp,
        gstRate: item.gstRate !== undefined && item.gstRate !== null ? String(item.gstRate) : prev.gstRate,
        stockQuantity: String(includeAllProductVariants && siblingItems.length > 1 ? totalAvail : primaryAvail),
        categoryIds:
          prev.categoryIds.length === 0 && matchedCategory
            ? [matchedCategory.id]
            : prev.categoryIds,
        variants: mappedVariants,
      };
    });

    setErpPickerOpen(false);
  };

  const handleUnlinkErp = () => {
    setFormData((prev) => ({
      ...prev,
      erpProductId: '',
      erpVariantId: '',
      erpCurrentStock: null,
      erpAvailableStock: null,
      variants: (prev.variants || []).map((v) => ({
        ...v,
        erpProductId: '',
        erpVariantId: '',
      })),
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const validVariants = formData.variants
        ? formData.variants
            .filter((v) => (v && ((v.variantValue && v.variantValue.trim()) || v.imageUrl || v.erpVariantId || v.barcode)))
            .map((v, idx) => ({
              id: v.id,
              erpProductId: v.erpProductId?.trim() || formData.erpProductId?.trim() || null,
              erpVariantId: v.erpVariantId?.trim() || null,
              variantName: 'Color',
              variantValue: (v.variantValue || `Color ${idx + 1}`).trim(),
              colorCode: v.colorCode || null,
              imageUrl: v.imageUrl || null,
              stockQuantity: v.stockQuantity !== '' ? parseInt(v.stockQuantity, 10) || 0 : 0,
              sku: v.sku || undefined,
              barcode: v.barcode?.trim() || null,
            }))
        : [];

      const totalStock =
        validVariants.length > 0
          ? validVariants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0)
          : formData.stockQuantity !== ''
          ? parseInt(formData.stockQuantity, 10) || 0
          : 10;

      const attributes = [];
      if (formData.weaveType?.trim()) attributes.push({ name: 'Weave Type', value: formData.weaveType.trim() });
      if (formData.zariType?.trim()) attributes.push({ name: 'Zari Quality', value: formData.zariType.trim() });
      if (formData.occasion?.trim()) attributes.push({ name: 'Occasion', value: formData.occasion.trim() });
      if (formData.handloomCertification?.trim()) {
        attributes.push({ name: 'Handloom Certified', value: formData.handloomCertification.trim() });
      }

      // Save custom badge labels
      if (Array.isArray(formData.customLabels) && formData.customLabels.length > 0) {
        attributes.push({ name: 'Custom Badges', value: JSON.stringify(formData.customLabels) });
        formData.customLabels.forEach((lbl) => {
          if (lbl && lbl.trim()) {
            attributes.push({ name: 'Badge Label', value: lbl.trim() });
          }
        });
      }

      const payload = {
        ...formData,
        erpProductId: formData.erpProductId?.trim() || null,
        erpVariantId: formData.erpVariantId?.trim() || null,
        colour: formData.color?.trim() || null,
        color: formData.color?.trim() || null,
        attributes,
        purchasePrice: formData.purchasePrice ? parseFloat(formData.purchasePrice) : null,
        sellingPrice: parseFloat(formData.sellingPrice),
        mrp: formData.mrp ? parseFloat(formData.mrp) : null,
        gstRate: parseFloat(formData.gstRate) || 5,
        stockQuantity: totalStock,
        lowStockThreshold: parseInt(formData.lowStockThreshold, 10) || 3,
        barcode: formData.barcode?.trim() || null,
        videoUrl: formData.videoUrl?.trim() || null,
        images: formData.images.filter((img) => img.url && img.url.trim() !== ''),
        variants: validVariants,
      };

      if (isEdit) {
        await adminService.updateProduct(id, payload);
      } else {
        await adminService.createProduct(payload);
      }

      navigate('/admin/products');
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Error saving product');
    } finally {
      setLoading(false);
    }
  };

  if (initialLoading) {
    return <div className="p-12 text-center text-sm text-neutral-500 animate-pulse">Loading product details...</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <Link
            to="/admin/products"
            className="p-2 border border-neutral-200 rounded-lg hover:bg-neutral-50 text-neutral-600 transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <span className="text-xs font-semibold tracking-widest uppercase text-[#C5A05A]">
              {isEdit ? 'Edit Saree' : 'New Product Entry'}
            </span>
            <h1 className="text-2xl font-heading font-bold text-[#292323]">
              {isEdit ? formData.name || 'Edit Product' : 'Add Saree to Catalog'}
            </h1>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <Link to="/admin/products">
            <Button variant="outline" size="sm">
              Cancel
            </Button>
          </Link>
          <Button
            type="button"
            onClick={handleSubmit}
            variant="primary"
            size="sm"
            disabled={loading}
            className="bg-[#641B32] hover:bg-[#7B1E35]"
          >
            <Save className="w-4 h-4 mr-1.5" />
            <span>{loading ? 'Saving...' : isEdit ? 'Update Saree' : 'Publish Saree'}</span>
          </Button>
        </div>
      </div>

      {error && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-lg">
          {error}
        </div>
      )}

      {/* Import from Main ERP Inventory (POS Single Source of Truth) */}
      <div className="bg-gradient-to-r from-[#641B32]/5 via-amber-50/60 to-white p-5 rounded-lg border border-[#C5A05A]/50 shadow-xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Database className="w-4 h-4 text-[#641B32]" />
              <h2 className="text-sm font-heading font-bold text-[#292323]">
                Import from ERP Inventory (pos.swaradasareecenter.in)
              </h2>
              {isErpSynced && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase">
                  <CheckCircle2 className="w-3 h-3" />
                  ERP Synced
                </span>
              )}
            </div>
            <p className="text-[11px] text-neutral-600">
              {isErpSynced
                ? 'Name, barcode, SKU, selling price, MRP, and stock are synced from Main ERP. Upload variant photos, add website description, and toggle publish below.'
                : 'Select a saree from the Main ERP Inventory to auto-fill name, variant, barcode, SKU, selling price, MRP, and live stock.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isErpSynced && (
              <button
                type="button"
                onClick={handleUnlinkErp}
                className="px-3 py-1.5 rounded border border-neutral-300 bg-white hover:bg-neutral-50 text-neutral-600 text-xs font-medium cursor-pointer"
                title="Unlink from ERP to edit fields manually"
              >
                Unlink ERP
              </button>
            )}
            <Button
              type="button"
              onClick={handleOpenErpPicker}
              variant="primary"
              size="sm"
              className="bg-[#641B32] hover:bg-[#7B1E35]"
            >
              <Database className="w-3.5 h-3.5 mr-1.5" />
              <span>{isErpSynced ? 'Change ERP Item' : 'Select from ERP Main Inventory'}</span>
            </Button>
          </div>
        </div>

        {isErpSynced && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 p-3 bg-white rounded-lg border border-emerald-200/80 text-[11px]">
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">ERP Product</span>
              <span className="font-bold text-[#292323] line-clamp-1">{formData.name || '—'}</span>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">SKU</span>
              <span className="font-mono font-bold text-[#641B32]">{formData.sku || '—'}</span>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">Barcode</span>
              <span className="font-mono text-neutral-700">{formData.barcode || formData.variants?.[0]?.barcode || '—'}</span>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">Price / MRP</span>
              <span className="font-bold text-emerald-700">
                ₹{formData.sellingPrice || 0}
                {formData.mrp ? <span className="text-neutral-400 line-through ml-1 font-normal">₹{formData.mrp}</span> : null}
              </span>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">Current Stock</span>
              <span className="font-bold text-neutral-800">{formData.erpCurrentStock ?? formData.stockQuantity ?? 0}</span>
            </div>
            <div>
              <span className="block text-[10px] text-neutral-400 uppercase font-semibold">Available Stock</span>
              <span className="font-bold text-[#641B32]">{formData.erpAvailableStock ?? formData.stockQuantity ?? 0}</span>
            </div>
          </div>
        )}

        {erpPickerOpen && (
          <div className="bg-white rounded-lg border border-[#C5A05A] p-4 shadow-md space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  autoFocus
                  value={erpSearch}
                  onChange={(e) => setErpSearch(e.target.value)}
                  placeholder="Search ERP inventory by product name, barcode, or SKU..."
                  className="w-full pl-9 pr-3 py-2 border border-neutral-300 rounded text-xs focus:outline-none focus:border-[#641B32]"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadErpCatalog(true)}
                  disabled={erpLoading}
                  className="inline-flex items-center gap-1 px-3 py-2 border border-neutral-200 rounded text-xs text-neutral-700 hover:bg-neutral-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${erpLoading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
                <button
                  type="button"
                  onClick={() => setErpPickerOpen(false)}
                  className="p-2 border border-neutral-200 rounded text-neutral-500 hover:bg-neutral-50 cursor-pointer"
                  title="Close ERP Picker"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {erpError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded">
                {erpError}
              </div>
            )}

            {erpLoading ? (
              <div className="py-8 text-center text-xs text-neutral-500 animate-pulse">
                Fetching live catalog from Main ERP Inventory...
              </div>
            ) : filteredErpItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-neutral-500">
                No matching items found in ERP inventory.
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto divide-y divide-neutral-100 border border-neutral-200 rounded">
                {filteredErpItems.map((item, idx) => {
                  const siblingCount = item.erpProductId
                    ? erpCatalog.filter((c) => c.erpProductId === item.erpProductId).length
                    : 1;
                  return (
                    <div
                      key={`${item.erpVariantId || item.sku || item.barcode || idx}`}
                      className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-amber-50/40 text-xs"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-bold text-[#292323] flex flex-wrap items-center gap-1.5">
                          <span>{item.name}</span>
                          {item.variantName && (
                            <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-semibold">
                              {item.variantName}
                            </span>
                          )}
                          {item.categoryName && (
                            <span className="px-2 py-0.5 rounded bg-neutral-100 text-neutral-600 text-[10px]">
                              {item.categoryName}
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-neutral-600 font-mono">
                          <span>Code: <strong className="text-[#641B32]">{item.productCode || item.sku || '—'}</strong></span>
                          {item.sku && item.productCode && item.sku !== item.productCode && (
                            <span className="text-neutral-400">ERP SKU: {item.sku}</span>
                          )}
                          <span>Barcode: {item.barcode || '—'}</span>
                          <span className="font-sans font-bold text-[#641B32]">
                            ₹{item.sellingPrice}
                            {item.mrp ? ` (MRP ₹${item.mrp})` : ''}
                          </span>
                          <span className="font-sans">
                            Stock: <strong>{item.availableStock}</strong> avail / {item.currentStock} curr
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {siblingCount > 1 && (
                          <button
                            type="button"
                            onClick={() => handleSelectErpItem(item, true)}
                            className="px-2.5 py-1.5 rounded border border-[#C5A05A] text-[#641B32] hover:bg-amber-50 text-[11px] font-semibold cursor-pointer"
                          >
                            Import All {siblingCount} Variants
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSelectErpItem(item, false)}
                          className="px-3 py-1.5 rounded bg-[#641B32] hover:bg-[#7B1E35] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Select
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-6 text-xs">
        {/* Basic Information */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
            <h2 className="text-sm font-heading font-bold text-[#292323]">
              1. Core Identification & SKU
            </h2>
            {isErpSynced && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                <Lock className="w-3 h-3" /> Managed by ERP
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Product Title / Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                readOnly={isErpSynced}
                value={formData.name}
                onChange={handleNameChange}
                placeholder="e.g. Royal Peshwai Double Pallu Paithani Saree"
                className={`w-full px-3 py-2 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] ${
                  isErpSynced ? 'bg-neutral-100 text-neutral-700 cursor-not-allowed' : ''
                }`}
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                URL Slug <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={formData.slug}
                onChange={(e) => setFormData({ ...formData, slug: e.target.value })}
                className="w-full px-3 py-2 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] bg-neutral-50 font-mono"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Unique Product Code / SKU <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                readOnly={isErpSynced}
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value.toUpperCase() })}
                placeholder="e.g. S7B3 or P102"
                className={`w-full px-3 py-2 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] font-mono uppercase font-bold text-[#641B32] ${
                  isErpSynced ? 'bg-neutral-100 cursor-not-allowed' : ''
                }`}
              />
              <p className="text-[10px] text-neutral-500 mt-0.5">
                Matches the tags in the Kolhapur physical store for instant barcode search.
              </p>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Physical Barcode / Tag ID
              </label>
              <input
                type="text"
                readOnly={isErpSynced}
                value={formData.barcode}
                onChange={(e) => setFormData({ ...formData, barcode: e.target.value })}
                placeholder="890123456789"
                className={`w-full px-3 py-2 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] font-mono ${
                  isErpSynced ? 'bg-neutral-100 text-neutral-700 cursor-not-allowed' : ''
                }`}
              />
            </div>
          </div>
        </div>

        {/* Pricing & Inventory */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
            <h2 className="text-sm font-heading font-bold text-[#292323]">
              2. Pricing, Margin & Stock Inventory
            </h2>
            {isErpSynced && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                <Lock className="w-3 h-3" /> Synced from ERP
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            <div className="p-3 bg-amber-50/50 rounded-lg border border-amber-200/70">
              <label className="block font-semibold text-amber-900 mb-1">
                Purchase Price (Admin Only)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">₹</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={formData.purchasePrice}
                  onChange={(e) => setFormData({ ...formData, purchasePrice: e.target.value })}
                  placeholder="9500"
                  className="w-full pl-7 pr-3 py-1.5 border border-amber-300 rounded focus:outline-none focus:border-[#641B32] bg-white font-medium"
                />
              </div>
              <p className="text-[9px] text-amber-800 mt-1">Never shown to public customers</p>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Selling Price (INR) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">₹</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  required
                  readOnly={isErpSynced}
                  value={formData.sellingPrice}
                  onChange={(e) => setFormData({ ...formData, sellingPrice: e.target.value })}
                  placeholder="14999"
                  className={`w-full pl-7 pr-3 py-1.5 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] font-bold text-[#641B32] ${
                    isErpSynced ? 'bg-neutral-100 cursor-not-allowed' : ''
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                MRP (Strikethrough)
              </label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400">₹</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  readOnly={isErpSynced}
                  value={formData.mrp}
                  onChange={(e) => setFormData({ ...formData, mrp: e.target.value })}
                  placeholder="18999"
                  className={`w-full pl-7 pr-3 py-1.5 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] ${
                    isErpSynced ? 'bg-neutral-100 text-neutral-700 cursor-not-allowed' : ''
                  }`}
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                GST Rate (%)
              </label>
              <select
                value={formData.gstRate}
                onChange={(e) => setFormData({ ...formData, gstRate: e.target.value })}
                className="w-full px-3 py-1.5 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] bg-white"
              >
                <option value="0">0% (Nil)</option>
                <option value="5">5% (Handloom Sarees)</option>
                <option value="12">12% (Ready-made garments)</option>
                <option value="18">18% (Luxury accessories)</option>
              </select>
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">
                Available Stock Qty <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min="0"
                required
                readOnly={isErpSynced || (formData.variants && formData.variants.length > 0)}
                value={
                  formData.variants && formData.variants.length > 0
                    ? formData.variants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0)
                    : formData.stockQuantity
                }
                onChange={(e) => setFormData({ ...formData, stockQuantity: e.target.value })}
                className={`w-full px-3 py-1.5 border border-neutral-200 rounded focus:outline-none focus:border-[#641B32] font-semibold ${
                  isErpSynced || (formData.variants && formData.variants.length > 0)
                    ? 'bg-amber-50/70 text-[#641B32] cursor-not-allowed border-amber-300'
                    : ''
                }`}
              />
              {formData.variants && formData.variants.length > 0 && (
                <p className="text-[10px] text-amber-800 font-medium mt-1">
                  ⚡ Auto-summed from {formData.variants.length} color variants ({formData.variants.reduce((sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0), 0)} pcs total)
                </p>
              )}
            </div>
          </div>
        </div>

        {/* Specifications & Textile Details */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <h2 className="text-sm font-heading font-bold text-[#292323] border-b border-neutral-100 pb-2">
            3. Authentic Handloom Specifications
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Fabric</label>
              <input
                type="text"
                value={formData.fabric}
                onChange={(e) => setFormData({ ...formData, fabric: e.target.value })}
                placeholder="Pure Katan Silk / Chanderi"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Colour</label>
              <input
                type="text"
                value={formData.color}
                onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                placeholder="Maroon with Gold Zari"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Saree Length</label>
              <input
                type="text"
                value={formData.sareeLength}
                onChange={(e) => setFormData({ ...formData, sareeLength: e.target.value })}
                placeholder="5.5 meters"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Blouse Details</label>
              <input
                type="text"
                value={formData.blouseDetails}
                onChange={(e) => setFormData({ ...formData, blouseDetails: e.target.value })}
                placeholder="0.8 m unstitched matching piece"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Weave Technique</label>
              <input
                type="text"
                value={formData.weaveType}
                onChange={(e) => setFormData({ ...formData, weaveType: e.target.value })}
                placeholder="Handloom / Jacquard Weave"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Zari Quality</label>
              <input
                type="text"
                value={formData.zariType}
                onChange={(e) => setFormData({ ...formData, zariType: e.target.value })}
                placeholder="Tested Metallic Gold Zari"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Occasion</label>
              <input
                type="text"
                value={formData.occasion}
                onChange={(e) => setFormData({ ...formData, occasion: e.target.value })}
                placeholder="Wedding, Festive, Engagement"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Washing / Care</label>
              <input
                type="text"
                value={formData.washingInstructions}
                onChange={(e) => setFormData({ ...formData, washingInstructions: e.target.value })}
                placeholder="Dry Clean Only"
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Short Summary (Catalog)</label>
              <input
                type="text"
                value={formData.shortDescription}
                onChange={(e) => setFormData({ ...formData, shortDescription: e.target.value })}
                placeholder="Authentic Yeola Paithani woven with real peacock motifs."
                className="w-full px-3 py-1.5 border border-neutral-200 rounded"
              />
            </div>

            <div>
              <label className="block font-semibold text-neutral-700 mb-1">Full Description</label>
              <textarea
                rows="3"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                placeholder="Detailed story of the weave, legacy, pallu design..."
                className="w-full px-3 py-1.5 border border-neutral-200 rounded font-sans"
              />
            </div>
          </div>
        </div>

        {/* Categories Selection */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-3">
          <div className="flex items-center justify-between border-b border-neutral-100 pb-2">
            <h2 className="text-sm font-heading font-bold text-[#292323]">
              4. Categories & Collections
            </h2>
            <Link
              to="/admin/categories"
              className="text-[11px] font-semibold text-[#641B32] hover:underline"
            >
              + Manage Categories
            </Link>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 pt-1">
            {categories.map((c) => (
              <label
                key={c.id}
                className={`flex items-center space-x-2 p-2 rounded border cursor-pointer transition-colors ${
                  formData.categoryIds.includes(c.id)
                    ? 'border-[#641B32] bg-[#641B32]/5 text-[#641B32] font-semibold'
                    : 'border-neutral-200 hover:bg-neutral-50 text-neutral-700'
                }`}
              >
                <input
                  type="checkbox"
                  checked={formData.categoryIds.includes(c.id)}
                  onChange={() => handleCategoryToggle(c.id)}
                  className="rounded text-[#641B32] focus:ring-[#641B32]"
                />
                <span>{c.name}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Product Images Gallery */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-100 pb-3 gap-2">
            <div>
              <h2 className="text-sm font-heading font-bold text-[#292323]">
                5. Product Gallery & Photography
              </h2>
              <p className="text-neutral-500 text-[11px] mt-0.5">
                Upload photos from your computer or enter high-resolution image URLs.
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <Button
                type="button"
                onClick={handleAddImage}
                variant="outline"
                size="sm"
                className="text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                <span>Add Photo Slot</span>
              </Button>
            </div>
          </div>

          <div className="space-y-4">
            {formData.images.map((img, idx) => (
              <div
                key={idx}
                className="p-4 bg-neutral-50 rounded-lg border border-neutral-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#C5A05A]">
                    {img.isPrimary ? '★ Primary Cover Image' : `Gallery Image #${idx + 1}`}
                  </span>
                  <div className="flex items-center space-x-2">
                    <button
                      type="button"
                      onClick={() => handleSetPrimaryImage(idx)}
                      className={`px-2.5 py-1 rounded text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                        img.isPrimary
                          ? 'bg-[#C5A05A] text-white'
                          : 'border border-neutral-300 text-neutral-600 hover:bg-neutral-100'
                      }`}
                    >
                      {img.isPrimary ? 'Cover Image' : 'Set As Cover'}
                    </button>
                    {formData.images.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveImage(idx)}
                        className="p-1 text-neutral-400 hover:text-rose-600 rounded cursor-pointer"
                        title="Remove Image"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <ImageUploader
                  value={img.url}
                  onChange={(newUrl) => handleImageChange(idx, 'url', newUrl)}
                  label="Upload Photo"
                  placeholder="e.g. Upload photo from computer or paste image URL..."
                />

                <div>
                  <label className="block text-[11px] font-medium text-neutral-600 mb-1">
                    Photo Description / Alt Text
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Pallu close-up, Zari border detail, Pleats view"
                    value={img.altText}
                    onChange={(e) => handleImageChange(idx, 'altText', e.target.value)}
                    className="w-full px-3 py-1.5 border border-neutral-200 rounded bg-white text-xs"
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* 5B. Product Video & Drape Preview */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-100 pb-3 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <Video className="w-4 h-4 text-[#641B32]" />
                <h2 className="text-sm font-heading font-bold text-[#292323]">
                  5B. Saree Drape Video / Product Reel (Optional)
                </h2>
              </div>
              <p className="text-neutral-500 text-[11px] mt-0.5">
                Upload a real video of the saree drape, pallu flow, or model reel (MP4, WebM up to 20MB).
              </p>
            </div>
            {formData.videoUrl && (
              <button
                type="button"
                onClick={() => setFormData({ ...formData, videoUrl: '' })}
                className="text-xs text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
              >
                Remove Video
              </button>
            )}
          </div>

          <div className="p-4 bg-neutral-50 rounded-lg border border-neutral-200 space-y-3">
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <label className="inline-flex items-center justify-center px-4 py-2 rounded-lg bg-[#641B32] hover:bg-[#7B1E35] text-white text-xs font-semibold cursor-pointer shadow-xs transition-colors shrink-0">
                <Video className="w-3.5 h-3.5 mr-1.5" />
                <span>{videoUploading ? 'Uploading Video...' : 'Upload Video File'}</span>
                <input
                  type="file"
                  accept="video/mp4,video/webm,video/quicktime,video/ogg"
                  onChange={handleVideoUpload}
                  disabled={videoUploading}
                  className="hidden"
                />
              </label>
              <span className="text-xs text-neutral-400 font-medium">OR enter Video / YouTube URL:</span>
              <input
                type="text"
                value={formData.videoUrl}
                onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                placeholder="YouTube link (e.g. youtu.be/... or watch?v=...) or /uploads/..."
                className="w-full sm:flex-1 px-3 py-2 border border-neutral-200 rounded bg-white text-xs font-mono"
              />
            </div>

            {formData.videoUrl ? (
              <div className="mt-3 p-3 bg-white rounded-lg border border-neutral-200 flex flex-col sm:flex-row gap-4 items-center">
                <div className="w-48 h-28 bg-black rounded-lg overflow-hidden shrink-0 shadow-xs relative">
                  {getYouTubeVideoId(formData.videoUrl) ? (
                    <iframe
                      src={getYouTubeEmbedUrl(formData.videoUrl, {
                        autoPlay: true,
                        loop: true,
                        muted: true,
                        controls: true,
                      })}
                      title="YouTube Drape Preview"
                      className="w-full h-full border-0"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <video
                      ref={(el) => {
                        if (el) {
                          el.defaultMuted = true;
                          el.muted = true;
                          const p = el.play();
                          if (p !== undefined) p.catch(() => {});
                        }
                      }}
                      src={formData.videoUrl}
                      controls
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="text-xs space-y-1">
                  <div className="font-semibold text-emerald-700 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                    Video Attached & Active
                  </div>
                  <p className="text-neutral-500 text-[11px] line-clamp-1 font-mono">
                    {formData.videoUrl}
                  </p>
                  <p className="text-neutral-400 text-[10px]">
                    This video will appear with a "🎥 Drape Video" preview player on the customer product page.
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-neutral-400 italic">
                No video attached yet. You can attach a smartphone video or boutique shoot reel showing how the saree falls and glitters.
              </p>
            )}
          </div>
        </div>

        {/* 6. Color Variants & Specific Images */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-neutral-100 pb-3 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <Palette className="w-4 h-4 text-[#C5A05A]" />
                <h2 className="text-sm font-heading font-bold text-[#292323]">
                  6. Color Variants & Separate Images
                </h2>
              </div>
              <p className="text-neutral-500 text-[11px] mt-0.5">
                Add multiple color choices with separate photos, swatch colors, and stock counts (e.g. 15 photos with 1 qty each).
              </p>
              {isErpSynced && formData.erpAvailableStock !== null && formData.variants?.length > 0 && (() => {
                const allocatedSum = formData.variants.reduce(
                  (sum, v) => sum + (parseInt(v.stockQuantity, 10) || 0),
                  0
                );
                const matchesErp = allocatedSum === Number(formData.erpAvailableStock);
                return (
                  <p className={`text-[11px] font-semibold mt-1 ${matchesErp ? 'text-emerald-700' : 'text-amber-700'}`}>
                    {matchesErp ? '✓' : '⚠'} Allocated across {formData.variants.length} color(s): {allocatedSum} / {formData.erpAvailableStock} ERP stock
                  </p>
                );
              })()}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center justify-center px-3 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-[#C5A05A] text-[#641B32] text-xs font-semibold cursor-pointer transition-colors">
                <Plus className="w-3.5 h-3.5 mr-1" />
                <span>{bulkVariantUploading ? 'Uploading Photos...' : 'Bulk Upload Color Photos (1 pc each)'}</span>
                <input
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={handleBulkVariantUpload}
                  disabled={bulkVariantUploading}
                  className="hidden"
                />
              </label>
              <Button
                type="button"
                onClick={handleAddVariant}
                variant="outline"
                size="sm"
                className="text-xs"
              >
                <Plus className="w-3.5 h-3.5 mr-1" />
                <span>Add Color Variant</span>
              </Button>
            </div>
          </div>

          {(!formData.variants || formData.variants.length === 0) ? (
            <div className="text-center py-6 border-2 border-dashed border-neutral-200 rounded-lg text-neutral-400 text-xs">
              No color variants added yet. Click &quot;Add Color Variant&quot; above to add specific saree shades with distinct photos.
            </div>
          ) : (
            <div className="space-y-4">
              {formData.variants.map((v, idx) => (
                <div
                  key={idx}
                  ref={(el) => {
                    variantRefs.current[idx] = el;
                  }}
                  className="p-4 bg-amber-50/40 rounded-lg border border-amber-200/60 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center space-x-2">
                      <span
                        className="w-4 h-4 rounded-full border border-black/20 shadow-xs inline-block"
                        style={{ backgroundColor: v.colorCode || '#FFFFFF' }}
                      />
                      <span className="text-xs font-bold text-[#641B32]">
                        Color Variant #{idx + 1}: {v.variantValue || 'Untitled Shade'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveVariant(idx)}
                      className="p-1 text-neutral-400 hover:text-rose-600 rounded cursor-pointer"
                      title="Remove Color Variant"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                    <div className="sm:col-span-5">
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Color / Variant Name <span className="text-red-500">*</span>
                      </label>
                      <input
                        type="text"
                        readOnly={Boolean(v.erpVariantId)}
                        value={v.variantValue}
                        onChange={(e) => handleVariantChange(idx, 'variantValue', e.target.value)}
                        placeholder="e.g. Peacock Blue, Rani Pink, Wine Red"
                        className={`w-full px-3 py-1.5 text-xs border border-neutral-200 rounded ${
                          v.erpVariantId ? 'bg-neutral-100 text-neutral-700 cursor-not-allowed' : 'bg-white'
                        }`}
                        required
                      />
                    </div>

                    <div className="sm:col-span-4">
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Swatch Color
                      </label>
                      <div className="flex items-center space-x-2">
                        <input
                          type="color"
                          value={v.colorCode || '#FFFFFF'}
                          onChange={(e) => handleVariantChange(idx, 'colorCode', e.target.value)}
                          className="w-8 h-8 rounded border border-neutral-300 p-0.5 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={v.colorCode || '#FFFFFF'}
                          onChange={(e) => handleVariantChange(idx, 'colorCode', e.target.value)}
                          placeholder="#FFFFFF"
                          className="w-24 px-2 py-1.5 text-xs font-mono border border-neutral-200 rounded bg-white"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-3">
                      <label className="block text-[11px] font-semibold text-neutral-700 mb-1">
                        Stock Qty
                      </label>
                      <input
                        type="number"
                        min="0"
                        readOnly={Boolean(v.erpVariantId)}
                        value={v.stockQuantity}
                        onChange={(e) => handleVariantChange(idx, 'stockQuantity', e.target.value)}
                        placeholder="10"
                        className={`w-full px-3 py-1.5 text-xs border border-neutral-200 rounded ${
                          v.erpVariantId ? 'bg-neutral-100 text-neutral-700 cursor-not-allowed' : 'bg-white'
                        }`}
                      />
                    </div>
                  </div>

                  {(v.sku || v.barcode || v.erpVariantId) && (
                    <div className="flex flex-wrap gap-3 text-[10px] font-mono text-neutral-600 bg-white/80 px-2.5 py-1.5 rounded border border-amber-200/60">
                      <span>SKU: <strong>{v.sku || '—'}</strong></span>
                      <span>Barcode: <strong>{v.barcode || '—'}</strong></span>
                      {v.erpVariantId && (
                        <span className="text-emerald-700 font-sans font-semibold">✓ ERP Variant Synced</span>
                      )}
                    </div>
                  )}

                  <div>
                    <ImageUploader
                      value={v.imageUrl}
                      onChange={(newUrl) => handleVariantChange(idx, 'imageUrl', newUrl)}
                      label={`Photo for ${v.variantValue || `Color #${idx + 1}`}`}
                      placeholder="Upload photo or paste URL for this specific color..."
                    />
                  </div>
                </div>
              ))}

              {/* Bottom Add Variant Button so admin doesn't need to scroll back up */}
              <div className="pt-1 flex justify-end">
                <Button
                  type="button"
                  onClick={handleAddVariant}
                  variant="outline"
                  size="sm"
                  className="text-xs border-dashed border-[#641B32]/50 text-[#641B32] hover:bg-[#641B32]/5"
                >
                  <Plus className="w-3.5 h-3.5 mr-1" />
                  <span>+ Add Another Color Variant</span>
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Product Badges & Trust Labels (Image Overlay Badges) */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-neutral-100 pb-3">
            <div>
              <h2 className="text-sm font-heading font-bold text-[#292323] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-[#D4AF37]" />
                5. Product Badges & Custom Overlay Labels
              </h2>
              <p className="text-xs text-neutral-500 mt-0.5">
                Customize the luxury golden badge labels (e.g. &ldquo;✦ Pure Handloom&rdquo;, &ldquo;✦ Silk Mark Certified&rdquo;) displayed over the product image and catalog cards.
              </p>
            </div>
            <span className="self-start sm:self-auto text-xs bg-amber-50 text-[#85581A] px-2.5 py-1 rounded-full font-semibold border border-amber-200/60">
              {formData.customLabels?.length || 0} Badges Active
            </span>
          </div>

          {/* Active Badges List */}
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-2">
              Active Badges Displayed on Saree:
            </label>
            {formData.customLabels && formData.customLabels.length > 0 ? (
              <div className="flex flex-wrap gap-2 p-3 bg-neutral-50/80 rounded-lg border border-neutral-200/70">
                {formData.customLabels.map((lbl, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-gradient-to-r from-[#D4AF37] to-[#B89230] text-[#1E1719] text-xs font-bold uppercase tracking-wider rounded-full shadow-xs border border-amber-300/50"
                  >
                    <span>{lbl}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = formData.customLabels.filter((_, i) => i !== idx);
                        setFormData({
                          ...formData,
                          customLabels: updated,
                          isHandloom: updated.some((l) => l.toLowerCase().includes('handloom')),
                        });
                      }}
                      className="w-4 h-4 rounded-full bg-black/15 hover:bg-black/30 flex items-center justify-center text-[11px] leading-none transition-colors cursor-pointer"
                      title="Remove label"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <div className="p-3 bg-neutral-50 rounded-lg border border-dashed border-neutral-300 text-xs text-neutral-500 italic">
                No badges active. The product image will display cleanly without overlay badges.
              </div>
            )}
          </div>

          {/* Add Custom Badge Input */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-neutral-700">
              Add Custom Badge Text:
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={newLabelInput}
                onChange={(e) => setNewLabelInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    if (newLabelInput.trim()) {
                      const text = newLabelInput.trim();
                      const current = formData.customLabels || [];
                      if (!current.includes(text)) {
                        const updated = [...current, text];
                        setFormData({
                          ...formData,
                          customLabels: updated,
                          isHandloom: updated.some((l) => l.toLowerCase().includes('handloom')),
                        });
                      }
                      setNewLabelInput('');
                    }
                  }
                }}
                placeholder="Type any label e.g., '✦ Powerloom Special', '✦ Tested Zari', '✦ Semi Paithani'..."
                className="flex-1 px-3 py-2 text-xs border border-neutral-300 rounded focus:ring-1 focus:ring-[#641B32] focus:border-[#641B32]"
              />
              <button
                type="button"
                onClick={() => {
                  if (newLabelInput.trim()) {
                    const text = newLabelInput.trim();
                    const current = formData.customLabels || [];
                    if (!current.includes(text)) {
                      const updated = [...current, text];
                      setFormData({
                        ...formData,
                        customLabels: updated,
                        isHandloom: updated.some((l) => l.toLowerCase().includes('handloom')),
                      });
                    }
                    setNewLabelInput('');
                  }
                }}
                className="px-4 py-2 bg-[#641B32] hover:bg-[#4E1325] text-white text-xs font-bold rounded shadow-xs transition-colors cursor-pointer"
              >
                + Add Label
              </button>
            </div>
          </div>

          {/* 1-Click Preset Badges */}
          <div>
            <label className="block text-xs font-semibold text-neutral-600 mb-1.5">
              Popular 1-Click Preset Badges (Click to toggle):
            </label>
            <div className="flex flex-wrap gap-1.5">
              {[
                '✦ Pure Handloom',
                '✦ Silk Mark Certified',
                '✦ Authentic Yeola Paithani',
                '✦ Handwoven Heritage',
                '✦ 100% Pure Silk',
                '✦ Tested Gold Zari',
                '✦ Traditional Nauvari',
                '✦ Bestseller Saree',
                '✦ Limited Edition',
                '✦ Festive Special',
                '✦ Powerloom / Mill Weave',
              ].map((preset) => {
                const isActive = (formData.customLabels || []).includes(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      const current = formData.customLabels || [];
                      let updated;
                      if (isActive) {
                        updated = current.filter((l) => l !== preset);
                      } else {
                        updated = [...current, preset];
                      }
                      setFormData({
                        ...formData,
                        customLabels: updated,
                        isHandloom: updated.some((l) => l.toLowerCase().includes('handloom')),
                      });
                    }}
                    className={`px-3 py-1 rounded-full text-xs font-medium transition-all cursor-pointer border ${
                      isActive
                        ? 'bg-[#641B32] text-white border-[#641B32] shadow-xs'
                        : 'bg-white hover:bg-neutral-100 text-neutral-700 border-neutral-200'
                    }`}
                  >
                    {isActive ? `✓ ${preset}` : `+ ${preset}`}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Weave / Handloom Specification Control (hidden by default) */}
          <div className="pt-3 border-t border-neutral-100 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block font-semibold text-neutral-700 text-xs mb-1">
                Handloom Specification Row (Optional — Off by Default)
              </label>
              <select
                value={formData.handloomCertification || ''}
                onChange={(e) => {
                  const val = e.target.value;
                  setFormData({
                    ...formData,
                    handloomCertification: val,
                    isHandloom: val.includes('Yes'),
                  });
                }}
                className="w-full px-3 py-1.5 text-xs border border-neutral-200 rounded focus:ring-1 focus:ring-[#641B32]"
              >
                <option value="">Not Shown (Hide from Specification Table)</option>
                <option value="Yes (Authentic Handloom)">Yes (Authentic Handloom)</option>
                <option value="Powerloom / Mill">Powerloom / Mill</option>
                <option value="Semi-Handloom Weave">Semi-Handloom Weave</option>
                <option value="Artisanal Handcrafted">Artisanal Handcrafted</option>
                <option value="Jacquard Machine Weave">Jacquard Machine Weave</option>
              </select>
              <p className="text-[11px] text-neutral-400 mt-1">
                Leave as &ldquo;Not Shown&rdquo; for regular sarees; choose &ldquo;Yes&rdquo; only for genuine handloom sarees.
              </p>
            </div>
          </div>
        </div>

        {/* Toggles & Visibility */}
        <div className="bg-white p-5 rounded-lg border border-neutral-200 shadow-sm flex flex-wrap gap-6">
          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.isActive}
              onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
              className="rounded text-[#641B32] focus:ring-[#641B32]"
            />
            <span className="font-semibold text-neutral-800">Publish Immediately to Storefront</span>
          </label>

          <label className="flex items-center space-x-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.isFeatured}
              onChange={(e) => setFormData({ ...formData, isFeatured: e.target.checked })}
              className="rounded text-[#641B32] focus:ring-[#641B32]"
            />
            <span className="font-semibold text-neutral-800">Feature on Homepage Banner Grid</span>
          </label>
        </div>

        {/* Bottom Actions */}
        <div className="flex items-center justify-end space-x-3 pt-2">
          <Link to="/admin/products">
            <Button variant="outline" size="sm">
              Cancel
            </Button>
          </Link>
          <Button
            type="submit"
            variant="primary"
            size="sm"
            disabled={loading}
            className="bg-[#641B32] hover:bg-[#7B1E35] px-6"
          >
            <Save className="w-4 h-4 mr-1.5" />
            <span>{loading ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Product'}</span>
          </Button>
        </div>
      </form>
    </div>
  );
};

export default ProductForm;
