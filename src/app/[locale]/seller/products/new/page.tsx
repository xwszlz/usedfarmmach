"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useTranslations, useLocale } from "next-intl";
import { ArrowLeft, Loader2, CheckCircle, AlertCircle, Camera, Video, Plus, X, Sparkles, ChevronDown } from "lucide-react";
import Link from "next/link";
import SellerAiAssistant from "@/components/seller/ai-assistant";
import { matchPortByLocation } from "@/lib/port-matcher";
import { CHINA_PROVINCES, INTERNATIONAL_COUNTRIES, findCountryInText } from "@/lib/location-data";
import { buildLocationText } from "@/lib/location-parser";
import { getMetricMode } from "@/lib/metric-mode";

const CONDITIONS = [
  { value: "excellent", label: "优秀/全新" },
  { value: "good", label: "良好/正常使用" },
  { value: "fair", label: "一般/有磨损" },
  { value: "poor", label: "较差/需维修" },
];

const DRIVE_SYSTEMS = ["二驱", "四驱", "全液压驱动"];
const TRADE_TERMS = ["FOB", "CIF", "CFR", "EXW", "其他"];
const MAX_IMAGES = 12;

// 拍摄建议标签（提示顺序，不强制对应图片位置）
// 前三位固定为 整机全貌 → 型号铭牌 → 仪表盘：
//   仪表盘是填「工时」的唯一数据来源，提到第 3 位让外勤优先拍到。
const PHOTO_SUGGESTIONS = [
  "整机全貌", "型号铭牌", "仪表盘", "驾驶室",
  "发动机舱", "作业机构", "轮胎/底盘", "后视图",
  "割台/附件", "侧面全身", "细节特写", "损伤部位",
];

export default function NewProductPage() {
  const router = useRouter();
  const locale = useLocale();
  // P0 增长方案 2026-09-06：表单 24 字段 → 8 必填 + 选填折叠区；估值 prefill 提示条
  const t = useTranslations("sellerPublish");
  const [brands, setBrands] = useState<{ id: string; nameZh: string }[]>([]);
  const [categories, setCategories] = useState<{ id: string; nameZh: string }[]>([]);

  const [brandMode, setBrandMode] = useState<"select" | "custom">("select");
  const [catMode, setCatMode] = useState<"select" | "custom">("custom");
  const [locationMode, setLocationMode] = useState<"domestic" | "international">("domestic");

  const [form, setForm] = useState({
    brandId: "", brandName: "", categoryId: "", categoryName: "",
    modelName: "", year: 2020, workingHours: "", baleCount: "", condition: "good",
    priceCny: "", location: "",
    country: "CN" as string, province: "" as string, city: "" as string,
    enginePower: "", engineType: "柴油发动机", driveSystem: "二驱",
    overallLength: "", overallWidth: "", overallHeight: "", netWeight: "",
    mainConfig: "", descOther: "",
    priceMode: "por", tradeTerm: "FOB", tradePort: "天津港",
    isChineseBrand: false as boolean,
    contactName: "", contactPhone: "", contactWechat: "", contactEmail: "",
    // 2026-11-22：邮箱是否在商品页公开展示。默认 false；且必须验证通过才真的展示。
    contactEmailPublic: false,
  });
  // 数量参数三分法：有动力→工时，打捆/打包→打包数，其他无动力机具→都不显示
  const metricMode = getMetricMode(form.categoryName);

  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<{ url: string; name: string }[]>([]);
  const [videoFiles, setVideoFiles] = useState<File[]>([]);

  const [videoPreviews, setVideoPreviews] = useState<{ url: string; name: string; duration: number }[]>([]);
  const [aiTriggerVideo, setAiTriggerVideo] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [aiFilledFields, setAiFilledFields] = useState<Set<string>>(new Set());
  const [aiReferencePrice, setAiReferencePrice] = useState<number | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const prefillAppliedRef = useRef(false);
  // 估值 prefill 提示条开关（C 任务：替代旧的 result 复用展示）
  const [prefillActive, setPrefillActive] = useState(false);

  useEffect(() => {
    fetch("/api/brands-categories").then(r => r.json()).then(d => {
      if (d.success) { setBrands(d.brands); setCategories(d.categories); }
    });
  }, []);

  // 开放直连 P0：用注册信息预填联系方式（仅填空字段，不覆盖用户输入）
  const contactPrefilledRef = useRef(false);
  useEffect(() => {
    if (contactPrefilledRef.current) return;
    const token = localStorage.getItem("token");
    if (!token) return;
    contactPrefilledRef.current = true;
    fetch("/api/auth/me", { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then((d: any) => {
        const u = d?.data?.user || {};
        setForm(prev => ({
          ...prev,
          contactName: prev.contactName || u.companyName || u.username || "",
          contactPhone: prev.contactPhone || u.phone || "",
          contactEmail: prev.contactEmail || u.email || "",
        }));
      })
      .catch(() => {});
  }, []);

  // 一键发布 prefill: 从URL参数 ?prefill=true&brand=...&model=...&category=...&year=...&hp=...
  // 读出后填入表单对应字段，按名称匹配 brand/category id，绿色高亮提示用户
  useEffect(() => {
    // 等品牌/品类列表加载完
    if (brands.length === 0 || categories.length === 0) return;
    if (prefillAppliedRef.current) return; // 防重复
    if (typeof window === "undefined") return;

    const params = new URLSearchParams(window.location.search);
    if (params.get("prefill") !== "true") return;

    prefillAppliedRef.current = true;

    const brand = params.get("brand") || "";
    const model = params.get("model") || "";
    const category = params.get("category") || "";
    const year = params.get("year") || "";
    const hp = params.get("hp") || "";

    if (!brand && !model && !category && !year && !hp) return;

    const filled = new Set<string>();

    // 匹配 brand
    let matchedBrand: { id: string; nameZh: string } | undefined;
    if (brand) {
      matchedBrand = brands.find((b) => b.nameZh === brand)
        || brands.find((b) => b.nameZh.includes(brand) || brand.includes(b.nameZh));
    }

    // 匹配 category
    let matchedCategory: { id: string; nameZh: string } | undefined;
    let finalCategoryName = "";
    let nextCatMode: "select" | "custom" = "custom";
    if (category) {
      matchedCategory = categories.find((c) => c.nameZh === category)
        || categories.find((c) => c.nameZh.includes(category) || category.includes(c.nameZh));
      if (matchedCategory) {
        finalCategoryName = matchedCategory.nameZh;
        nextCatMode = "select";
      } else {
        finalCategoryName = category;
        nextCatMode = "custom";
      }
    }

    setForm((f) => ({
      ...f,
      brandId: matchedBrand?.id || f.brandId,
      brandName: matchedBrand?.nameZh || brand || f.brandName,
      categoryId: matchedCategory?.id || f.categoryId,
      categoryName: finalCategoryName || f.categoryName,
      modelName: model || f.modelName,
      year: year ? Number(year) : f.year,
      enginePower: hp || f.enginePower,
    }));

    if (matchedBrand) {
      setBrandMode("select");
      filled.add("brandId");
      filled.add("brandName");
    } else if (brand) {
      setBrandMode("custom");
      filled.add("brandName");
    }
    if (category) {
      setCatMode(nextCatMode);
      filled.add("categoryName");
      if (nextCatMode === "select") filled.add("categoryId");
    }
    if (model) filled.add("modelName");
    if (year) filled.add("year");
    if (hp) filled.add("enginePower");

    setAiFilledFields(filled);

    // 滚动到顶部 + 显示预填提示条（C 任务）
    setTimeout(() => {
      window.scrollTo({ top: 0, behavior: "smooth" });
      setPrefillActive(true);
    }, 100);
  }, [brands, categories]);

  // 清除估值预填：还原被带入的字段 + 关闭提示条 + 去掉绿色高亮
  const clearPrefill = () => {
    setPrefillActive(false);
    setAiFilledFields(new Set());
    setBrandMode("select");
    setCatMode("custom");
    setForm((f) => ({
      ...f,
      brandId: "", brandName: "",
      categoryId: "", categoryName: "",
      modelName: "", year: 2020, enginePower: "",
    }));
  };

  const update = (key: string, value: any) => {
    setForm(f => {
      const newForm = { ...f, [key]: value };
      // 当产地结构化字段变化时，自动拼接 location 显示文本
      if (key === "country" || key === "province" || key === "city") {
        const locText = buildLocationText(
          key === "country" ? value : newForm.country,
          key === "province" ? value : newForm.province,
          key === "city" ? value : newForm.city
        );
        if (locText) {
          newForm.location = locText;
          // 自动匹配发货港口
          const matchedPort = matchPortByLocation(locText);
          if (matchedPort) newForm.tradePort = matchedPort;
        }
      }
      // 旧的 location 直接输入时也匹配港口
      if (key === "location" && value) {
        const matchedPort = matchPortByLocation(value);
        newForm.tradePort = matchedPort;
      }
      return newForm;
    });
    // 清除AI填充标记（用户手动修改了）
    setAiFilledFields(prev => { const n = new Set(prev); n.delete(key); return n; });
  };

  // 切换产地模式时重置相关字段
  const handleLocationModeChange = (mode: "domestic" | "international") => {
    setLocationMode(mode);
    if (mode === "domestic") {
      setForm(f => ({ ...f, country: "CN", province: "", city: "", location: "" }));
    } else {
      setForm(f => ({ ...f, country: "", province: "", city: "", location: "" }));
    }
  };

  // 省份变更时更新城市列表和 location 文本
  const handleProvinceChange = (provinceName: string) => {
    setForm(f => {
      const newForm = { ...f, province: provinceName, city: "" };
      const locText = buildLocationText("CN", provinceName, "");
      if (locText) {
        newForm.location = locText;
        const matchedPort = matchPortByLocation(locText);
        if (matchedPort) newForm.tradePort = matchedPort;
      }
      return newForm;
    });
    setAiFilledFields(prev => { const n = new Set(prev); n.delete("province"); return n; });
  };

  // 城市变更时更新 location 文本
  const handleCityChange = (cityName: string) => {
    setForm(f => {
      const newForm = { ...f, city: cityName };
      const locText = buildLocationText("CN", newForm.province, cityName);
      if (locText) {
        newForm.location = locText;
        const matchedPort = matchPortByLocation(locText);
        if (matchedPort) newForm.tradePort = matchedPort;
      }
      return newForm;
    });
    setAiFilledFields(prev => { const n = new Set(prev); n.delete("city"); return n; });
  };

  // 国际国家变更时更新 location 文本
  const handleCountryChange = (countryCode: string) => {
    setForm(f => {
      const newForm = { ...f, country: countryCode };
      const locText = buildLocationText(countryCode, "", "");
      if (locText) {
        newForm.location = locText;
      }
      return newForm;
    });
    setAiFilledFields(prev => { const n = new Set(prev); n.delete("country"); return n; });
  };

  // 获取当前选中省份的城市列表
  const currentProvinceCities = CHINA_PROVINCES.find(p => p.nameZh === form.province)?.cities || [];

  // ===== Step 1: 图片上传 =====
  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const total = imageFiles.length + files.length;
    if (total > MAX_IMAGES) {
      setResult({ success: false, message: `最多上传 ${MAX_IMAGES} 张图片，当前已有 ${imageFiles.length} 张` });
      return;
    }

    const validFiles: File[] = [];
    files.forEach((f) => {
      if (f.size > 10 * 1024 * 1024) {
        setResult({ success: false, message: `图片 ${f.name} 超过 10MB，请压缩后上传` });
        return;
      }
      validFiles.push(f);
    });

    setImageFiles((prev) => [...prev, ...validFiles]);
    setImagePreviews((prev) => [
      ...prev,
      ...validFiles.map((f) => ({ url: URL.createObjectURL(f), name: f.name })),
    ]);
    // 上传图片后清除视频触发（图片优先）
    if (aiTriggerVideo) setAiTriggerVideo(null);
    // 清除提示
    if (result && !result.success) setResult(null);
  };

  const removeImage = (index: number) => {
    setImageFiles((prev) => prev.filter((_, i) => i !== index));
    setImagePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  // ===== Step 2: 视频上传（多视频，最多3个）=====
  const MAX_VIDEOS = 3;
  const MAX_VIDEO_DURATION = 60; // 秒
  const MAX_VIDEO_SIZE = 20 * 1024 * 1024; // 20MB

  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    // 检查总数
    const remaining = MAX_VIDEOS - videoFiles.length;
    if (remaining <= 0) {
      setResult({ success: false, message: `最多上传 ${MAX_VIDEOS} 个视频` });
      return;
    }

    const toAdd: File[] = [];
    const previewsToAdd: { url: string; name: string; duration: number }[] = [];

    for (const f of files.slice(0, remaining)) {
      // 校验文件大小
      if (f.size > MAX_VIDEO_SIZE) {
        setResult({ success: false, message: `视频文件不能超过 20MB（${f.name}）` });
        continue;
      }
      toAdd.push(f);
      previewsToAdd.push({
        url: URL.createObjectURL(f),
        name: f.name,
        duration: 0, // 时长在提交时通过 video 元素读取
      });
    }

    if (toAdd.length > 0) {
      setVideoFiles(prev => [...prev, ...toAdd]);
      setVideoPreviews(prev => [...prev, ...previewsToAdd]);
      // 如果没有图片，设置第一个视频作为AI触发源
      if (imageFiles.length === 0 && videoFiles.length === 0) {
        setAiTriggerVideo(toAdd[0]);
      }
    }

    // 清空 input 以便重复选择
    e.target.value = "";
  };

  const handleDeleteVideo = (idx: number) => {
    URL.revokeObjectURL(videoPreviews[idx]?.url);
    setVideoFiles(prev => prev.filter((_, i) => i !== idx));
    setVideoPreviews(prev => prev.filter((_, i) => i !== idx));
    if (idx === 0 && videoFiles.length === 1) {
      setAiTriggerVideo(null);
    }
  };

  // 读取视频时长
  const getVideoDuration = (url: string): Promise<number> => {
    return new Promise((resolve) => {
      const video = document.createElement("video");
      video.preload = "metadata";
      video.onloadedmetadata = () => {
        resolve(Math.round(video.duration) || 0);
      };
      video.onerror = () => resolve(0);
      video.src = url;
    });
  };

  // ===== AI 识别回调 =====
  const handleAiFill = (data: any) => {
    const filledKeys = new Set<string>();
    Object.entries(data).forEach(([key, value]) => {
      if (value !== "" && value !== undefined && value !== null) {
        filledKeys.add(key);
      }
    });

    // ── 品类匹配：优先匹配数据库已有 Category，匹配不到则回退自定义输入 ──
    let matchedCategoryId = "";
    let matchedCategoryName = "";
    let nextCatMode: "select" | "custom" = "custom";
    if (data.category) {
      const matched = categories.find((c) => c.nameZh === data.category);
      if (matched) {
        matchedCategoryId = matched.id;
        matchedCategoryName = matched.nameZh;
        nextCatMode = "select";
        filledKeys.add("categoryId");
        filledKeys.add("categoryName");
      } else {
        // 模糊匹配（包含关系），提升命中率
        const fuzzy = categories.find(
          (c) => c.nameZh.includes(data.category) || data.category.includes(c.nameZh)
        );
        if (fuzzy) {
          matchedCategoryId = fuzzy.id;
          matchedCategoryName = fuzzy.nameZh;
          nextCatMode = "select";
          filledKeys.add("categoryId");
          filledKeys.add("categoryName");
        } else {
          matchedCategoryName = data.category;
          nextCatMode = "custom";
          filledKeys.add("categoryName");
        }
      }
    }
    setAiFilledFields(filledKeys);

    // ── 产地：后端已结构化为 country(ISO code)/province/city ──
    // 兼容后端偶发返回国家名的情况，统一转为 ISO code
    let countryCode = data.country || "";
    if (countryCode && countryCode !== "CN" && countryCode.length > 2) {
      const countryData = findCountryInText(countryCode);
      if (countryData) countryCode = countryData.code;
    }
    const aiProvince = data.province || "";
    const aiCity = data.city || "";
    const isDomestic = countryCode === "CN" || (!countryCode && !!aiProvince);
    const effectiveCountry = isDomestic ? "CN" : countryCode;
    const locText = buildLocationText(effectiveCountry, aiProvince, aiCity);

    setForm((f) => {
      const newForm = {
        ...f,
        brandName: data.brandName || f.brandName,
        modelName: data.modelName || f.modelName,
        categoryId: matchedCategoryId || f.categoryId,
        categoryName: matchedCategoryName || f.categoryName,
        year: data.year || f.year,
        enginePower: data.enginePower || f.enginePower,
        engineType: data.engineType || f.engineType,
        driveSystem: data.driveSystem || f.driveSystem,
        overallLength: data.overallLength || f.overallLength,
        overallWidth: data.overallWidth || f.overallWidth,
        overallHeight: data.overallHeight || f.overallHeight,
        netWeight: data.netWeight || f.netWeight,
        mainConfig: data.mainConfig || f.mainConfig,
        workingHours: data.workingHours || f.workingHours,
        condition: data.condition || f.condition,
        priceMode: data.priceMode || f.priceMode,
        tradeTerm: data.tradeTerm || f.tradeTerm,
        // 后端已将港口归一化为中文标准港口名
        tradePort: data.tradePort || f.tradePort,
        isChineseBrand: data.isChineseBrand ?? f.isChineseBrand,
        country: effectiveCountry || f.country,
        province: isDomestic ? aiProvince : "",
        city: isDomestic ? aiCity : "",
        location: locText || f.location,
        // 注意：价格 (priceCny) 不由 AI 填充，参考价格仅在 AI 识别结果面板展示
      };
      // 国内且有省份：按省份精确匹配最近港口（优先于后端推断）
      if (isDomestic && aiProvince && locText) {
        newForm.tradePort = matchPortByLocation(locText);
      }
      return newForm;
    });

    // 品类模式切换
    if (data.category) setCatMode(nextCatMode);
    // AI 匹配到 categoryId → 直接选中
    if (data.categoryId) {
      setForm((f) => ({ ...f, categoryId: data.categoryId }));
    }

    // 参考价格仅存储，不填入价格输入框
    if (data.referencePrice) {
      setAiReferencePrice(data.referencePrice);
    }

    // 产地模式切换
    if (!isDomestic && effectiveCountry) {
      setLocationMode("international");
    } else if (isDomestic) {
      setLocationMode("domestic");
    }

    // 品牌模式切换：AI 匹配到 brandId → select 模式直接选中，否则 custom
    if (data.brandId) {
      setBrandMode("select");
      setForm((f) => ({ ...f, brandId: data.brandId, brandName: "" }));
    } else if (data.brandName) {
      setBrandMode("custom");
    }
    setResult({ success: true, message: `AI 识别结果已填充到表单${data.isChineseBrand ? "（国内农机）" : "（国际农机）"}，请核对绿色标记的字段` });
  };

  // ===== Canvas 图片压缩（优化上传速度）=====
  // 策略：先按 1024px/quality0.6 压；如果仍 >1MB，二次压到 800px/quality0.5
  const compressImageOnce = (file: File, maxDim: number, quality: number): Promise<File> => {
    return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) {
            height = Math.round((height / width) * maxDim);
            width = maxDim;
          } else {
            width = Math.round((width / height) * maxDim);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) { URL.revokeObjectURL(url); resolve(file); return; }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(url);
            if (blob) {
              const compressed = new File([blob], file.name.replace(/\.\w+$/, ".jpg"), { type: "image/jpeg" });
              resolve(compressed);
            } else {
              resolve(file);
            }
          },
          "image/jpeg",
          quality
        );
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  };

  const compressImage = async (file: File): Promise<File> => {
    if (file.size < 300 * 1024) return file; // <300KB 不压
    let compressed = await compressImageOnce(file, 1024, 0.6);
    if (compressed.size > 1024 * 1024) {
      compressed = await compressImageOnce(compressed, 800, 0.5);
    }
    return compressed;
  };

  // ===== 直传 OSS 辅助函数 =====
  const uploadToOss = async (
    file: File,
    folder: string,
    token: string
  ): Promise<string> => {
    // 1. 获取预签名 URL
    const signRes = await fetch("/api/oss/sign", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        folder,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
      }),
    });

    if (!signRes.ok) {
      const errData = await signRes.json().catch(() => ({}));
      throw new Error(errData.error || `签名请求失败（HTTP ${signRes.status}）`);
    }

    const { uploadUrl, publicUrl } = await signRes.json();

    // 2. 直传 OSS
    const putRes = await fetch(uploadUrl, {
      method: "PUT",
      body: file,
      headers: {
        "Content-Type": file.type || "application/octet-stream",
      },
    });

    if (!putRes.ok) {
      throw new Error(`OSS 上传失败（HTTP ${putRes.status}）`);
    }

    return publicUrl as string;
  };

  // ===== 提交 =====
  const handleSubmit = async () => {
    // 校验：缺什么提示什么（2026-12-01 老板反馈）
    // 原先是一次性罗列「品牌、品类、型号、年份、工况/小时数、价格、地区为必填」，
    // 用户看不出自己到底差哪一项，还得逐项比对。现在改为动态收集真正缺失的字段，
    // 只报当前缺的那几项，已填好的不再出现。
    //
    // 2026-12-01 补：品类此前只标了 * 却从不校验，用户不选也照样提交，
    // 落库后 categoryName 被兜底成「其他」，在 /products 筛选与 SEO 里等于消失。
    // 现按品牌同样的 select/custom 双分支补齐，与 UI 上的 * 承诺一致。
    const missing: string[] = [];
    if (imageFiles.length === 0) missing.push("产品图片");
    if (brandMode === "select" ? !form.brandId : !form.brandName) missing.push("品牌");
    if (catMode === "select" ? !form.categoryId : !form.categoryName) missing.push("品类");
    if (!form.modelName) missing.push("型号");
    if (!form.year) missing.push("出厂年份");
    // 数量参数按品类三分法：有动力必填工时，打捆机必填打包数，其他无动力机具不校验
    if (metricMode === "workingHours" && !form.workingHours) missing.push("工况/小时数");
    if (metricMode === "baleCount" && !form.baleCount) missing.push("打包数");
    if (!form.priceCny) missing.push("价格");
    if (locationMode === "domestic" && !form.province) missing.push("产地省份");
    if (locationMode === "international" && !form.country) missing.push("产地国家");

    if (missing.length > 0) {
      setResult({
        success: false,
        message:
          missing.length === 1
            ? `还差 1 项，请填写${missing[0]}`
            : `还差 ${missing.length} 项：${missing.join("、")}`,
      });
      return;
    }

    // 产地派生值兜底：省份/国家选了但 location 没算出来（理论上不该发生）
    if (!form.location) {
      setResult({ success: false, message: "产地信息不完整，请重新选择产地" });
      return;
    }

    setSubmitting(true);
    setResult(null);

    try {
      const token = localStorage.getItem("token");
      if (!token) {
        setResult({ success: false, message: "请先登录后再发布" });
        setSubmitting(false);
        return;
      }

      // ── 压缩图片 ──
      setResult({ success: false, message: "正在压缩图片..." });
      const compressedImages: File[] = [];
      for (const f of imageFiles) {
        const compressed = await compressImage(f);
        compressedImages.push(compressed);
      }

      // ── 校验视频时长 ──
      const videoDurations: number[] = [];
      for (let i = 0; i < videoPreviews.length; i++) {
        const dur = await getVideoDuration(videoPreviews[i].url);
        videoDurations.push(dur);
        if (dur > MAX_VIDEO_DURATION) {
          setResult({ success: false, message: `视频时长不能超过 ${MAX_VIDEO_DURATION} 秒（${videoPreviews[i].name}）` });
          setSubmitting(false);
          return;
        }
      }

      const totalFiles = compressedImages.length + videoFiles.length;
      let uploadedCount = 0;
      const folder = `uploads/tmp/${Date.now()}`;

      // ── 直传图片到 OSS ──
      const imageUrls: string[] = [];
      for (let i = 0; i < compressedImages.length; i++) {
        setResult({
          success: false,
          message: `正在上传图片 ${i + 1}/${compressedImages.length}...`,
        });
        try {
          const url = await uploadToOss(compressedImages[i], folder, token);
          imageUrls.push(url);
          uploadedCount++;
        } catch (err: any) {
          setResult({
            success: false,
            message: `图片上传失败（${compressedImages[i].name}）：${err.message || "未知错误"}`,
          });
          setSubmitting(false);
          return;
        }
      }

      // ── 直传视频到 OSS ──
      const videoUrls: string[] = [];
      for (let i = 0; i < videoFiles.length; i++) {
        setResult({
          success: false,
          message: `正在上传视频 ${i + 1}/${videoFiles.length}...`,
        });
        try {
          const url = await uploadToOss(videoFiles[i], folder, token);
          videoUrls.push(url);
          uploadedCount++;
        } catch (err: any) {
          setResult({
            success: false,
            message: `视频上传失败（${videoFiles[i].name}）：${err.message || "未知错误"}`,
          });
          setSubmitting(false);
          return;
        }
      }

      // ── 提交产品信息（只传 OSS URL，不传文件）──
      setResult({ success: false, message: "正在提交产品信息..." });

      const fd = new FormData();
      fd.append("brandId", form.brandId);
      fd.append("brandName", form.brandName);
      fd.append("categoryId", form.categoryId);
      fd.append("categoryName", form.categoryName || "其他");
      fd.append("modelName", form.modelName);
      fd.append("year", String(form.year));
      // 数量参数互斥：只提交当前品类对应的字段，另一个传空（后端写 null）
      fd.append("workingHours", metricMode === "workingHours" ? form.workingHours : "");
      fd.append("baleCount", metricMode === "baleCount" ? form.baleCount : "");
      fd.append("condition", form.condition);
      fd.append("priceCny", form.priceCny);
      fd.append("location", form.location);
      fd.append("country", form.country);
      fd.append("province", form.province);
      fd.append("city", form.city);
      fd.append("enginePower", form.enginePower);
      fd.append("engineType", form.engineType);
      fd.append("driveSystem", form.driveSystem);
      fd.append("overallLength", form.overallLength);
      fd.append("overallWidth", form.overallWidth);
      fd.append("overallHeight", form.overallHeight);
      fd.append("netWeight", form.netWeight);
      fd.append("mainConfig", form.mainConfig);
      fd.append("descOther", form.descOther || "");
      fd.append("priceMode", form.priceMode);
      fd.append("tradeTerm", form.tradeTerm);
      fd.append("tradePort", form.tradePort);
      fd.append("isChineseBrand", String(form.isChineseBrand));
      // 开放直连 P0：卖家联系方式
      fd.append("contactName", form.contactName);
      fd.append("contactPhone", form.contactPhone);
      fd.append("contactWechat", form.contactWechat);
      fd.append("contactEmail", form.contactEmail);
      fd.append("contactEmailPublic", String(form.contactEmailPublic));
      // 传递 OSS URL 数组（JSON 字符串），不再是文件
      fd.append("imageUrls", JSON.stringify(imageUrls));
      if (videoUrls.length > 0) {
        fd.append("videoUrls", JSON.stringify(videoUrls));
      }
      if (videoDurations.length > 0) {
        fd.append("videoDurations", JSON.stringify(videoDurations));
      }

      const res = await fetch("/api/seller/products", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      let data;
      try {
        data = await res.json();
      } catch {
        data = { success: false, error: `服务器返回异常（HTTP ${res.status}）` };
      }

      if (data.success) {
        setResult({ success: true, message: `发布成功！剩余 ${data.creditsRemaining} 积分` });
        setTimeout(() => router.push(`/${locale}/seller/products`), 2500);
      } else if (res.status === 401) {
        setResult({ success: false, message: "请先登录后再发布" });
      } else if (res.status === 402 || data.code === "INSUFFICIENT_CREDITS") {
        // 发布仅需积分闸门：积分不足 → 402（body 含 balance/required）
        const balance = typeof data.balance === "number" ? data.balance : data.credits;
        setResult({
          success: false,
          message:
            typeof balance === "number"
              ? `积分不足！当前 ${balance} 积分，发布需 ${data.required ?? 1} 积分。请先充值后再发布。`
              : data.error || "积分不足，请先充值后再发布",
        });
      } else if (res.status === 403) {
        // 403 为权限等其他拒绝（月度额度闸门已移除，不再有 QUOTA_EXCEEDED）
        setResult({ success: false, message: data.error || "发布被拒绝（403）" });
      } else {
        setResult({ success: false, message: data.error || `发布失败（HTTP ${res.status}）` });
      }
    } catch (err: any) {
      console.error("[Publish] 发布失败:", err);
      const errMsg = err?.message || String(err) || "未知错误";
      setResult({
        success: false,
        message: errMsg.includes("fetch") || errMsg.includes("Failed to fetch")
          ? "网络连接失败，请检查网络后重试"
          : `发布异常：${errMsg.substring(0, 100)}`,
      });
    } finally {
      setSubmitting(false);
    }
  };

  // AI填充字段的高亮样式
  const fieldClass = (key: string) =>
    aiFilledFields.has(key)
      ? "w-full rounded-lg border border-green-400 bg-green-50 px-3 py-2.5 text-sm focus:border-primary-500 focus:outline-none"
      : "w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-primary-500 focus:outline-none";

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <Link href={`/${locale}/seller/products`} className="mb-6 flex items-center gap-1 text-sm text-gray-500 hover:text-gray-700">
        <ArrowLeft className="h-4 w-4" /> 返回产品列表
      </Link>

      <h1 className="mb-2 text-2xl font-bold text-gray-900">发布新产品</h1>
      <p className="mb-8 text-sm text-gray-500">
        先传图片 → 传视频 → 智能识别 → 确认参数 → 发布
      </p>

      {/* ===== 估值预填提示条（C 任务）===== */}
      {prefillActive && (
        <div className="mb-6 flex items-center justify-between gap-3 rounded-lg bg-green-50 p-3 text-sm text-green-700">
          <span className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 shrink-0" />
            {t("prefillBanner")}
          </span>
          <button
            onClick={clearPrefill}
            className="shrink-0 rounded border border-green-300 px-2.5 py-1 text-xs font-medium text-green-700 hover:bg-green-100"
          >
            {t("prefillClear")}
          </button>
        </div>
      )}

      {/* ===== Step 1: 上传图片 ===== */}
      <div className="mb-6 rounded-xl border bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-sm font-bold text-white">1</span>
          <h2 className="text-base font-bold text-gray-800">上传农机图片</h2>
          <span className="text-xs text-gray-400">{imageFiles.length}/{MAX_IMAGES} 张</span>
        </div>

        {/* 拍摄建议 */}
        <div className="mb-4 flex flex-wrap gap-2">
          {PHOTO_SUGGESTIONS.map((s, i) => (
            <span key={s} className={`rounded-full px-2.5 py-1 text-[11px] ${
              i < imageFiles.length ? "bg-primary-100 text-primary-700" : "bg-gray-100 text-gray-400"
            }`}>
              {i < imageFiles.length && "✓ "}{s}
            </span>
          ))}
        </div>

        {/* 已上传图片网格 */}
        {imagePreviews.length > 0 && (
          <div className="mb-3 grid grid-cols-3 gap-3 sm:grid-cols-4">
            {imagePreviews.map((img, idx) => (
              <div key={idx} className="relative rounded-lg border border-gray-200 bg-gray-50 p-1">
                <img src={img.url} alt={img.name} className="h-24 w-full rounded object-cover" />
                <span className={`absolute left-1 top-1 rounded px-1.5 py-0.5 text-[10px] font-medium ${
                  idx === 0 ? "bg-primary-600 text-white" : "bg-gray-600 text-white"
                }`}>
                  {idx === 0 ? "封面" : `图${idx + 1}`}
                </span>
                <button
                  onClick={() => removeImage(idx)}
                  className="absolute -right-1.5 -top-1.5 rounded-full bg-red-500 p-0.5 text-white hover:bg-red-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 上传按钮 */}
        {imagePreviews.length < MAX_IMAGES && (
          <div
            onClick={() => imageInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-6 transition-colors hover:border-primary-400 hover:bg-primary-50"
          >
            <Camera className="mb-2 h-8 w-8 text-gray-300" />
            <p className="text-sm font-medium text-gray-600">
              {imagePreviews.length === 0 ? "点击上传农机图片" : "继续添加图片"}
            </p>
            <p className="mt-1 text-xs text-gray-400">
              最多 {MAX_IMAGES} 张，单张不超过 10MB。图片越多识别越准确
            </p>
          </div>
        )}

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={handleImageSelect}
          className="hidden"
        />
      </div>

      {/* ===== Step 2: 上传运转视频（最多3个）===== */}
      <div className="mb-6 rounded-xl border bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-sm font-bold text-white">2</span>
          <h2 className="text-base font-bold text-gray-800">上传运转视频</h2>
          <span className="text-xs text-gray-400">可选，最多3个，60秒/20MB内</span>
        </div>

        {/* 已选视频列表 */}
        {videoPreviews.length > 0 && (
          <div className="mb-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            {videoPreviews.map((vp, idx) => (
              <div key={idx} className="relative">
                <video src={vp.url} controls className="w-full max-h-48 rounded-lg" />
                <p className="mt-1 text-center text-xs text-gray-500">
                  {vp.name} ({(videoFiles[idx]?.size / 1024 / 1024 || 0).toFixed(1)}MB)
                </p>
                <button onClick={() => handleDeleteVideo(idx)}
                  className="absolute -right-2 -top-2 rounded-full bg-red-500 p-1 text-white hover:bg-red-600">
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* 上传按钮（未满3个时显示） */}
        {videoFiles.length < MAX_VIDEOS && (
          <div
            onClick={() => videoInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-gray-300 bg-gray-50 p-6 transition-colors hover:border-primary-400 hover:bg-primary-50"
          >
            <Video className="mb-2 h-10 w-10 text-gray-300" />
            <p className="text-sm font-medium text-gray-600">
              点击上传视频（{videoFiles.length}/{MAX_VIDEOS}）
            </p>
            <p className="mt-1 text-xs text-gray-400">MP4格式，60秒内，20MB内。建议: 绕机全景+发动机启动+作业演示</p>
          </div>
        )}
        <input ref={videoInputRef} type="file" accept="video/*" multiple onChange={handleVideoSelect} className="hidden" />
      </div>

      {/* ===== Step 3: 智能识别 ===== */}
      <div className="mb-6">
        <div className="mb-4 flex items-center gap-2">
          <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-bold text-white ${
            imageFiles.length > 0 ? "bg-primary-600" : "bg-gray-300"
          }`}>3</span>
          <h2 className="text-base font-bold text-gray-800">AI 智能识别</h2>
        </div>

        <SellerAiAssistant
          imageFiles={imageFiles}
          videoFile={aiTriggerVideo}
          onFill={handleAiFill}
          autoTrigger={true}
        />
      </div>

      {/* ===== Step 4: 确认/修正参数 ===== */}
      <div className="mb-6 rounded-xl border bg-white p-6 shadow-sm">
        <div className="mb-4 flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-primary-600 text-sm font-bold text-white">4</span>
          <h2 className="text-base font-bold text-gray-800">确认农机参数</h2>
          {aiFilledFields.size > 0 && (
            <span className="rounded-full bg-green-100 px-2 py-0.5 text-[10px] font-medium text-green-700">
              {aiFilledFields.size} 个字段已由 AI 填充
            </span>
          )}
        </div>

        {/* 基本信息 */}
        <h3 className="mb-3 text-sm font-bold text-gray-700 border-b pb-1">基本信息</h3>

        <div className="mb-4">
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-medium text-gray-700">品牌 *</label>
            <button onClick={() => { setBrandMode(brandMode === "select" ? "custom" : "select"); setForm(f => ({ ...f, brandId: "", brandName: "" })); }}
              className="text-xs text-primary-600 hover:text-primary-700">
              {brandMode === "select" ? "找不到品牌？自定义输入" : "从列表选择"}
            </button>
          </div>
          {brandMode === "select" ? (
            <select value={form.brandId} onChange={e => update("brandId", e.target.value)}
              className={fieldClass("brandId")}>
              <option value="">选择品牌</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.nameZh}</option>)}
            </select>
          ) : (
            <input value={form.brandName} onChange={e => update("brandName", e.target.value)}
              placeholder="输入品牌名称，如：克拉斯、纽荷兰、约翰迪尔"
              className={fieldClass("brandName")} />
          )}
        </div>

        <div className="mb-4">
          <div className="flex items-center justify-between mb-1">
            <label className="text-sm font-medium text-gray-700">品类 *</label>
            <button onClick={() => { setCatMode(catMode === "select" ? "custom" : "select"); setForm(f => ({ ...f, categoryId: "", categoryName: "" })); }}
              className="text-xs text-primary-600 hover:text-primary-700">
              {catMode === "select" ? "找不到品类？自定义输入" : "从列表选择"}
            </button>
          </div>
          {catMode === "select" ? (
            <select value={form.categoryId} onChange={e => update("categoryId", e.target.value)}
              className={fieldClass("categoryId")}>
              <option value="">选择品类</option>
              {categories.map(c => <option key={c.id} value={c.id}>{c.nameZh}</option>)}
            </select>
          ) : (
            <input value={form.categoryName} onChange={e => update("categoryName", e.target.value)}
              placeholder="输入品类名称，如：青储机、打捆机、拖拉机"
              className={fieldClass("categoryName")} />
          )}
        </div>

        <div className="mb-4">
          <label className="mb-1 block text-sm font-medium text-gray-700">型号 *</label>
          <input value={form.modelName} onChange={e => update("modelName", e.target.value)}
            placeholder="如: 970、FR450、5300RC" className={fieldClass("modelName")} />
        </div>

        <div className="mb-4 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">出厂年份 *</label>
            <input type="number" value={form.year} onChange={e => update("year", e.target.value)}
              min={1980} max={2026} className={fieldClass("year")} />
          </div>
          <div>
            {/* 数量参数按品类三分法：有动力→工时，打捆/打包→打包数，其他无动力机具→隐藏 */}
            {metricMode === "workingHours" && (
              <>
                <label className="mb-1 block text-sm font-medium text-gray-700">{t("workingHours")} *</label>
                <input type="number" value={form.workingHours} onChange={e => update("workingHours", e.target.value)}
                  placeholder={t("workingHoursPlaceholder")} min={0} className={fieldClass("workingHours")} />
              </>
            )}
            {metricMode === "baleCount" && (
              <>
                <label className="mb-1 block text-sm font-medium text-gray-700">累计打包数 (捆) *</label>
                <input type="number" value={form.baleCount} onChange={e => update("baleCount", e.target.value)}
                  placeholder="如：45000" min={0} className={fieldClass("baleCount")} />
              </>
            )}
            {metricMode === "none" && (
              <>
                <label className="mb-1 block text-sm font-medium text-gray-700">作业量参数</label>
                <div className="rounded-md border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-500">
                  该品类（配套机具）不适用工时或打包数，可留空
                </div>
              </>
            )}
          </div>
        </div>

        {/* 价格与位置 */}
        <h3 className="mb-3 mt-6 text-sm font-bold text-gray-700 border-b pb-1">价格与位置</h3>

        <div className="mb-4 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">价格 (元) *</label>
            <input type="number" value={form.priceCny} onChange={e => update("priceCny", e.target.value)}
              placeholder="如: 1630000" className={fieldClass("priceCny")} />
            <p className="mt-1 text-xs text-gray-400">¥{form.priceCny ? (Number(form.priceCny) / 10000).toFixed(1) : "0"}万</p>
            {form.priceCny && Number(form.priceCny) > 0 && Number(form.priceCny) < 1000 && (
              <p className="mt-1 text-xs text-red-500">
                ⚠️ 价格过低，请确认单位为元（如 16 万请填 160000）
              </p>
            )}
            {aiReferencePrice !== null && aiReferencePrice > 0 && (
              <p className="mt-1 text-xs text-blue-500">
                AI参考价格: ¥{aiReferencePrice.toLocaleString()} ({(aiReferencePrice / 10000).toFixed(1)}万)
              </p>
            )}
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">产地 *</label>
            {/* 国内/国际切换 */}
            <div className="mb-2 flex gap-2">
              <button
                type="button"
                onClick={() => handleLocationModeChange("domestic")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  locationMode === "domestic"
                    ? "bg-primary-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                国内
              </button>
              <button
                type="button"
                onClick={() => handleLocationModeChange("international")}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                  locationMode === "international"
                    ? "bg-primary-600 text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                国际
              </button>
            </div>
            {/* 国内：省/市选择器 */}
            {locationMode === "domestic" ? (
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={form.province}
                  onChange={e => handleProvinceChange(e.target.value)}
                  className={fieldClass("province")}
                >
                  <option value="">选择省份</option>
                  {CHINA_PROVINCES.map(p => (
                    <option key={p.nameZh} value={p.nameZh}>{p.nameZh}</option>
                  ))}
                </select>
                <select
                  value={form.city}
                  onChange={e => handleCityChange(e.target.value)}
                  disabled={!form.province}
                  className={fieldClass("city")}
                >
                  <option value="">选择城市</option>
                  {currentProvinceCities.map(c => (
                    <option key={c.nameZh} value={c.nameZh}>{c.nameZh}</option>
                  ))}
                </select>
              </div>
            ) : (
              /* 国际：国家选择器 */
              <select
                value={form.country}
                onChange={e => handleCountryChange(e.target.value)}
                className={fieldClass("country")}
              >
                <option value="">选择国家</option>
                {INTERNATIONAL_COUNTRIES.map(c => (
                  <option key={c.code} value={c.code}>{c.nameZh}</option>
                ))}
              </select>
            )}
            {/* 显示自动生成的 location 文本 */}
            {form.location && (
              <p className="mt-1 text-xs text-gray-400">产地：{form.location}</p>
            )}
          </div>
        </div>

        {/* ── P0 增长方案 2026-09-06：选填字段折叠区（默认收起）── */}
        <details className="mt-6 rounded-lg border border-gray-200 bg-gray-50/60">
          <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-bold text-gray-700">
            <span>{t("moreInfoTitle")}</span>
            <ChevronDown className="h-4 w-4 text-gray-400 transition-transform [[open]>&]:rotate-180" />
          </summary>
          <div className="border-t border-gray-200 px-4 pb-4 pt-4">

        {/* 成色（转为选填） */}
        <div className="mb-4">
          <label className="mb-1 block text-sm font-medium text-gray-700">
            成色 <span className="text-xs font-normal text-gray-400">{t("optionalTag")}</span>
          </label>
          <select value={form.condition} onChange={e => update("condition", e.target.value)}
            className={fieldClass("condition")}>
            {CONDITIONS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
          </select>
        </div>

        {/* 详细规格 */}
        <h3 className="mb-3 text-sm font-bold text-gray-700 border-b pb-1">详细规格（推荐填写，提升曝光）</h3>

        <div className="mb-4 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">额定马力 (HP)</label>
            <input type="number" value={form.enginePower} onChange={e => update("enginePower", e.target.value)}
              placeholder="如: 480" min={0} className={fieldClass("enginePower")} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">发动机类型</label>
            <input value={form.engineType} onChange={e => update("engineType", e.target.value)}
              placeholder="柴油发动机" className={fieldClass("engineType")} />
          </div>
        </div>

        <div className="mb-4 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">驱动方式</label>
            <select value={form.driveSystem} onChange={e => update("driveSystem", e.target.value)}
              className={fieldClass("driveSystem")}>
              {DRIVE_SYSTEMS.map(d => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">主要配置</label>
            <input value={form.mainConfig} onChange={e => update("mainConfig", e.target.value)}
              placeholder="如: 冠军445割台, 自动导航" className={fieldClass("mainConfig")} />
          </div>
        </div>

        <p className="mb-2 text-xs text-gray-400">外形尺寸 (mm)</p>
        <div className="mb-4 grid grid-cols-3 gap-3">
          <div>
            <label className="mb-1 block text-xs text-gray-500">总长</label>
            <input type="number" value={form.overallLength} onChange={e => update("overallLength", e.target.value)}
              placeholder="mm" min={0} className={fieldClass("overallLength")} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">总宽</label>
            <input type="number" value={form.overallWidth} onChange={e => update("overallWidth", e.target.value)}
              placeholder="mm" min={0} className={fieldClass("overallWidth")} />
          </div>
          <div>
            <label className="mb-1 block text-xs text-gray-500">总高</label>
            <input type="number" value={form.overallHeight} onChange={e => update("overallHeight", e.target.value)}
              placeholder="mm" min={0} className={fieldClass("overallHeight")} />
          </div>
        </div>

        <div className="mb-4">
          <label className="mb-1 block text-sm font-medium text-gray-700">整机重量 (KG)</label>
          <input type="number" value={form.netWeight} onChange={e => update("netWeight", e.target.value)}
            placeholder="如: 14000" min={0} className={fieldClass("netWeight")} />
        </div>

        {/* 贸易信息 */}
        <h3 className="mb-3 mt-6 text-sm font-bold text-gray-700 border-b pb-1">贸易信息</h3>

        <div className="mb-4 grid grid-cols-3 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">价格模式</label>
            <select value={form.priceMode} onChange={e => update("priceMode", e.target.value)}
              className={fieldClass("priceMode")}>
              <option value="fob">FOB（固定价格）</option>
              <option value="por">询价 (POR)</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">贸易术语</label>
            <select value={form.tradeTerm} onChange={e => update("tradeTerm", e.target.value)}
              className={fieldClass("tradeTerm")}>
              {TRADE_TERMS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">发货港口</label>
            <select value={form.tradePort} onChange={e => update("tradePort", e.target.value)}
              className={fieldClass("tradePort")}>
              <option value="青岛港">青岛港</option>
              <option value="上海港">上海港</option>
              <option value="天津港">天津港</option>
              <option value="广州港">广州港</option>
              <option value="连云港">连云港</option>
              <option value="宁波港">宁波港</option>
              <option value="其他">其他</option>
            </select>
          </div>
        </div>

        {/* 补充描述 */}
        <h3 className="mb-3 text-sm font-bold text-gray-700 border-b pb-1">补充描述（可选）</h3>
        <textarea value={form.descOther} onChange={e => update("descOther", e.target.value)}
          rows={3} placeholder="其他需要补充的信息：维修历史、附带配件、特殊配置等"
          className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm focus:border-primary-500 focus:outline-none" />
          </div>
        </details>

        {/* 开放直连 P0：联系方式（买家可直接联系你） */}
        <h3 className="mb-3 mt-6 text-sm font-bold text-gray-700 border-b pb-1">联系方式（买家可直接联系你）</h3>
        <div className="mb-3 grid grid-cols-2 gap-4">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">联系人 / 公司名</label>
            <input type="text" value={form.contactName} onChange={e => update("contactName", e.target.value)}
              placeholder="如：张经理 / XX农机公司" className={fieldClass("contactName")} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">微信号</label>
            <input type="text" value={form.contactWechat} onChange={e => update("contactWechat", e.target.value)}
              placeholder="买家会加你微信洽谈" className={fieldClass("contactWechat")} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">电话</label>
            <input type="tel" value={form.contactPhone} onChange={e => update("contactPhone", e.target.value)}
              placeholder="如：+86 155 1139 5016" className={fieldClass("contactPhone")} />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">邮箱</label>
            <input type="email" value={form.contactEmail} onChange={e => update("contactEmail", e.target.value)}
              placeholder="如：you@example.com" className={fieldClass("contactEmail")} />
            <label className="mt-2 flex items-start gap-2 text-xs text-gray-600">
              <input type="checkbox" checked={form.contactEmailPublic}
                onChange={e => update("contactEmailPublic", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-gray-300 text-primary-600 focus:ring-primary-500" />
              <span>在商品页公开展示此邮箱（需先验证，验证通过后买家才能看到）</span>
            </label>
          </div>
        </div>
        <div className="mb-4 rounded-lg bg-blue-50 p-3 text-xs leading-relaxed text-blue-700">
          填写后，买家在你的产品页登录即可直接看到这些联系方式，双方直接洽谈、成交更快（至少填一项）。已用你的注册信息预填，可修改。仅登录用户可见，不对外公开抓取。
          <br />
          <strong>关于邮箱：</strong>默认不在商品页展示，只用于接收询价通知。勾选公开后，还需在产品发布完成、进入「编辑产品」页点「验证此邮箱」，点击邮件里的链接验证通过，买家才会看到。
        </div>
      </div>

      {/* ===== 结果提示 ===== */}
      {result && (
        <div className={`mb-4 flex items-center gap-2 rounded-lg p-3 text-sm ${result.success ? "bg-green-50 text-green-700" : "bg-red-50 text-red-600"}`}>
          {result.success ? <CheckCircle className="h-4 w-4" /> : <AlertCircle className="h-4 w-4" />}
          {result.message}
        </div>
      )}

      {/* ===== Step 5: 提交 ===== */}
      <button onClick={handleSubmit} disabled={submitting}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-primary-600 px-4 py-3.5 text-sm font-medium text-white hover:bg-primary-700 disabled:opacity-50">
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
        {submitting ? "发布中..." : "发布产品"}
      </button>
    </div>
  );
}
