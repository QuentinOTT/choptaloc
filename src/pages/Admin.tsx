import { verifyCarPromotion } from "@/lib/car-promotions";
import { readApiResponse } from "@/lib/api-response";
import { enabled } from "@/lib/pricing";
import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useClientAuth } from "@/hooks/use-client-auth";
import { useAvailabilities } from "@/hooks/use-availabilities";
import { API_URL } from "@/config/api";
import AvailabilityCalendar from "@/components/AvailabilityCalendar";
import GlobalCalendar from "@/components/GlobalCalendar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { X, Car, Calendar, Users, Settings, LogOut, Trash2, Edit, Check, XCircle, ArrowLeft, DollarSign, Euro, ChevronUp, ChevronDown, User, FileText, Shield, Key, Building2, Settings2, Save, Upload, Image as ImageIcon, TrendingUp, BarChart2 } from "lucide-react";
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Area, AreaChart, Legend
} from "recharts";
import { useSettings } from "@/context/SettingsContext";
import StatsChartSection, { MonthlyStat } from "@/components/StatsChartSection";

const documentLabels: Record<string, string> = {
  id_card_front: "Carte d'identité - Recto",
  id_card_back: "Carte d'identité - Verso",
  license_front: "Permis de conduire - Recto",
  license_back: "Permis de conduire - Verso",
  proof_of_address: "Justificatif de domicile",
};

interface Booking {
  id: string;
  carId: string;
  carBrand: string;
  carModel: string;
  userName: string;
  userEmail: string;
  userPhone: string;
  userId?: string;
  startDate: string;
  endDate: string;
  pickupTime?: string;
  dropoffTime?: string;
  totalPrice: number;
  status: "pending" | "confirmed" | "cancelled" | "completed";
  driverLicenseNumber?: string;
  driverLicenseDate?: string;
  pickupLocation?: string;
  dropoffLocation?: string;
  createdAt: string;
  notes?: string;
  modificationRequests?: ModificationRequest[];
}

interface ModificationRequest {
  id: string;
  bookingId: string;
  requestedBy: string; // userId
  requestedAt: string;
  changes: Record<string, any>;
  status: "pending" | "approved" | "rejected";
  rejectionReason?: string;
  is_admin_proposal?: boolean | number;
}

interface Car {
  id: string;
  brand: string;
  model: string;
  price: number;
  price_24h?: number;
  price_48h?: number;
  price_48h_wk?: number;
  price_72h_wk?: number;
  price_mon_fri?: number;
  weekendPrice?: number;
  weeklyPrice?: number;
  monthlyPrice?: number;
  isAvailable: boolean;
  imageUrl: string;
  tag?: string;
  color?: string;
  licensePlate?: string;
  caution_amount?: number;
  min_license_years?: number;
  has_promo?: boolean;
  promo_type?: 'percentage' | 'fixed';
  promo_value?: number;
}

const Admin = () => {
  const navigate = useNavigate();
  const { isAuthenticated, user, logout, isLoading } = useClientAuth();
  const { blockDatesForBooking } = useAvailabilities();

  // État pour les réservations
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingPage, setBookingPage] = useState(1);
  const [bookingTotal, setBookingTotal] = useState(0);
  const [bookingPages, setBookingPages] = useState(1);
  const BOOKING_LIMIT = 10;
  const [monthlyStats, setMonthlyStats] = useState<MonthlyStat[]>([]);
  const [statsTotals, setStatsTotals] = useState({
    revenue: 0,
    confirmedCount: 0,
    totalBookings: 0,
    averageBasket: 0,
  });
  const [excludeOwnerStats, setExcludeOwnerStats] = useState(false);
  const [ownerStatsInfo, setOwnerStatsInfo] = useState({
    ownerName: "Clarence Ntone",
    ownerEmail: "choptalocservice@gmail.com",
    totalBookings: 0,
    confirmedCount: 0,
    revenue: 0,
  });
  const [statsStatusCounts, setStatsStatusCounts] = useState<{
    pending: number;
    confirmed: number;
    cancelled: number;
    completed: number;
  } | null>(null);
  const [statsVehicleStats, setStatsVehicleStats] = useState<
    Record<string, { revenue: number; occupancyRate: number; bookedDays: number }> | null
  >(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [modificationRequests, setModificationRequests] = useState<ModificationRequest[]>([]);
  const [cars, setCars] = useState<Car[]>([]);
  const [date, setDate] = useState<Date | undefined>(undefined);
  const [showAddCar, setShowAddCar] = useState(false);
  const [showAddBooking, setShowAddBooking] = useState(false);
  const [newCarForm, setNewCarForm] = useState({
    brand: "",
    model: "",
    tag: "Disponible maintenant",
    price_per_day: "",
    price_24h: "",
    price_48h: "",
    price_48h_wk: "",
    price_72h_wk: "",
    price_mon_fri: "",
    weekly_price: "",
    monthly_price: "",
    caution_amount: "",
    min_license_years: "2",
    image_url: "",
    description: "",
    has_promo: false,
    promo_type: "percentage" as "percentage" | "fixed",
    promo_value: "",
  });
  const [newCarFeatures, setNewCarFeatures] = useState<string[]>([]);
  const [newCarFeatureInput, setNewCarFeatureInput] = useState("");
  const [newCarImagePreview, setNewCarImagePreview] = useState<string | null>(null);
  const [users, setUsers] = useState<any[]>([]);
  const [userDocuments, setUserDocuments] = useState<any[]>([]);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [expandedUser, setExpandedUser] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState("bookings");
  const [activeBookingSubTab, setActiveBookingSubTab] = useState("new");
  const [showCalendar, setShowCalendar] = useState(false);
  const [selectedCarForCalendar, setSelectedCarForCalendar] = useState<Car | null>(null);
  const [contactMessages, setContactMessages] = useState<any[]>([]);
  const [promoCodes, setPromoCodes] = useState<any[]>([]);
  const [promoCodesError, setPromoCodesError] = useState("");
  const [showPromoDialog, setShowPromoDialog] = useState(false);
  const [editingPromoCode, setEditingPromoCode] = useState<any | null>(null);
  const [promoForm, setPromoForm] = useState({
    code: "",
    discount_type: "percentage",
    discount_value: "",
    max_uses: "",
    valid_from: "",
    valid_until: "",
    min_booking_amount: "0",
    is_active: true,
    car_id: "",
    description: ""
  });
  const [showUnavailableCarsSetting, setShowUnavailableCarsSetting] = useState(() => {
    return localStorage.getItem('showUnavailableCars') === 'true';
  });
  const [showProposeMod, setShowProposeMod] = useState(false);
  const [selectedBookingForMod, setSelectedBookingForMod] = useState<Booking | null>(null);
  const [modProposalForm, setModProposalForm] = useState({
    startDate: "",
    endDate: "",
    pickupTime: "10:00",
    dropoffTime: "10:00",
    pickupLocation: "Récupération sur place",
    dropoffLocation: "Récupération sur place",
    notes: ""
  });

  const { refreshSettings } = useSettings();

  const [companySettings, setCompanySettings] = useState<any>({
    company_name: "ChopTaLoc",
    company_siret: "",
    company_address: "",
    company_phone: "",
    company_email: "",
    rental_min_age: "21",
    rental_min_license_years: "2",
    rental_default_deposit: "1000",
    opening_hours_week: "09:00 - 18:00",
    opening_hours_weekend: "10:00 - 16:00",
    maintenance_mode: "false",
    vacation_mode: "false",
    vacation_start: "",
    vacation_end: "",
    alert_message: "",
    global_discount: "0",
    hero_title_line1: "Louez l'Excellence,",
    hero_title_line2: "Pilotez l'Émotion",
    hero_subtitle: "Des véhicules premium à votre portée. Découvrez une expérience de location haut de gamme, sans compromis.",
    payment_link_acompte: "",
    payment_link_full: "",
    owner_notification_email: "choptalocservice@gmail.com",
    exclude_owner_from_stats: "false"
  });

  const [settingsActiveCategory, setSettingsActiveCategory] = useState("company");

  const saveGlobalSettings = async (updatedSettings: any) => {
    try {
      const response = await fetch(`${API_URL}/settings/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatedSettings)
      });
      if (response.ok) {
        setCompanySettings(prev => ({ ...prev, ...updatedSettings }));
        await refreshSettings();
        alert("Réglages enregistrés avec succès !");
      }
    } catch (e) {
      console.error(e);
      alert(e instanceof Error ? e.message : 'Erreur lors de l\'enregistrement');
    }
  };

  const saveCompanySettings = async () => {
    try {
      const response = await fetch(`${API_URL}/settings/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(companySettings)
      });
      if (response.ok) {
        alert('Réglages enregistrés avec succès !');
      }
    } catch (e) {
      console.error(e);
      alert('Erreur lors de l\'enregistrement');
    }
  };

  const deleteMessage = async (id: number) => {
    if (!confirm('Supprimer ce message ?')) return;
    try {
      const response = await fetch(`${API_URL}/contact/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setContactMessages(prev => prev.filter(m => m.id !== id));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const markMessageAsRead = (id: number) => {
    fetch(`${API_URL}/contact/${id}/read`, { method: 'PUT' })
      .then(res => {
        if (res.ok) {
          setContactMessages(prev => prev.map(m => m.id === id ? { ...m, is_read: true } : m));
        }
      })
      .catch(err => console.error(err));
  };

  const savePromoCode = async () => {
    try {
      const url = editingPromoCode 
        ? `${API_URL}/promo-codes/${editingPromoCode.id}`
        : `${API_URL}/promo-codes`;
      
      const method = editingPromoCode ? 'PUT' : 'POST';
      
      const response = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...promoForm,
          discount_value: parseFloat(promoForm.discount_value),
          max_uses: promoForm.max_uses ? parseInt(promoForm.max_uses) : null,
          min_booking_amount: parseFloat(promoForm.min_booking_amount)
        })
      });

      if (!response.ok) {
        const data = await readApiResponse<{ error?: string }>(response);
        alert(data.error || "Impossible d'enregistrer le code promotionnel.");
        return;
      }
      if (response.ok) {
        const updatedPromo = await readApiResponse<any>(response);
        if (editingPromoCode) {
          setPromoCodes(prev => prev.map(p => p.id === editingPromoCode.id ? updatedPromo : p));
        } else {
          setPromoCodes(prev => [updatedPromo, ...prev]);
        }
        setShowPromoDialog(false);
        setEditingPromoCode(null);
        setPromoForm({
          code: "",
          discount_type: "percentage",
          discount_value: "",
          max_uses: "",
          valid_from: "",
          valid_until: "",
          min_booking_amount: "0",
          is_active: true,
          car_id: "",
          description: ""
        });
        alert(editingPromoCode ? 'Code promo mis à jour' : 'Code promo créé');
      }
    } catch (e) {
      console.error(e);
      alert(e instanceof Error ? e.message : 'Erreur lors de l\'enregistrement');
    }
  };

  const deletePromoCode = async (id: number) => {
    if (!confirm('Supprimer ce code promo ?')) return;
    try {
      const response = await fetch(`${API_URL}/promo-codes/${id}`, { method: 'DELETE' });
      if (response.ok) {
        setPromoCodes(prev => prev.filter(p => p.id !== id));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const openEditPromo = (promo: any) => {
    setEditingPromoCode(promo);
    setPromoForm({
      code: promo.code,
      discount_type: promo.discount_type,
      discount_value: promo.discount_value.toString(),
      max_uses: promo.max_uses ? promo.max_uses.toString() : "",
      valid_from: promo.valid_from ? promo.valid_from.slice(0, 16) : "",
      valid_until: promo.valid_until ? promo.valid_until.slice(0, 16) : "",
      min_booking_amount: promo.min_booking_amount ? promo.min_booking_amount.toString() : "0",
      is_active: promo.is_active,
      car_id: promo.car_id ? String(promo.car_id) : "",
      description: promo.description || ""
    });
    setShowPromoDialog(true);
  };

  // États pour l'édition d'un véhicule
  const [editingCar, setEditingCar] = useState<any | null>(null);
  const [editCarForm, setEditCarForm] = useState({
    brand: "",
    model: "",
    tag: "",
    price_per_day: "",
    price_24h: "",
    price_48h: "",
    price_48h_wk: "",
    price_72h_wk: "",
    price_mon_fri: "",
    weekly_price: "",
    monthly_price: "",
    caution_amount: "",
    min_license_years: "2",
    image_url: "",
    description: "",
    has_promo: false,
    promo_type: "percentage" as "percentage" | "fixed",
    promo_value: "",
  });
  const [editCarFeatures, setEditCarFeatures] = useState<string[]>([]);
  const [editCarFeatureInput, setEditCarFeatureInput] = useState("");
  const [editCarImagePreview, setEditCarImagePreview] = useState<string | null>(null);

  const openEditCar = (car: any) => {
    setEditingCar(car);
    setEditCarForm({
      brand: car.brand || "",
      model: car.model || "",
      tag: car.tag || "",
      price_per_day: car.price ? car.price.toString() : (car.price_per_day ? car.price_per_day.toString() : ""),
      price_24h: car.price_24h ? car.price_24h.toString() : "",
      price_48h: car.price_48h ? car.price_48h.toString() : "",
      price_48h_wk: car.price_48h_wk ? car.price_48h_wk.toString() : "",
      price_72h_wk: car.price_72h_wk ? car.price_72h_wk.toString() : "",
      price_mon_fri: car.price_mon_fri ? car.price_mon_fri.toString() : "",
      weekly_price: car.weeklyPrice ? car.weeklyPrice.toString() : (car.weekly_price ? car.weekly_price.toString() : ""),
      monthly_price: car.monthlyPrice ? car.monthlyPrice.toString() : (car.monthly_price ? car.monthly_price.toString() : ""),
      caution_amount: car.caution_amount !== undefined && car.caution_amount !== null ? car.caution_amount.toString() : "",
      min_license_years: car.min_license_years !== undefined && car.min_license_years !== null ? car.min_license_years.toString() : "2",
      image_url: car.imageUrl || car.image_url || "",
      description: car.description || "",
      has_promo: enabled(car.has_promo),
      promo_type: (car.promo_type as "percentage" | "fixed") || "percentage",
      promo_value: car.promo_value !== undefined && car.promo_value !== null && car.promo_value !== 0 ? car.promo_value.toString() : "",
    });
    let parsedFeatures: string[] = [];
    if (car.features) {
      if (typeof car.features === 'string') {
        try { parsedFeatures = JSON.parse(car.features); } catch (e) {}
      } else if (Array.isArray(car.features)) {
        parsedFeatures = car.features;
      }
    }
    setEditCarFeatures(parsedFeatures);
    setEditCarImagePreview(car.imageUrl || car.image_url || null);
  };

  // Charger les données depuis l'API
  useEffect(() => {
    if (isAuthenticated) {
      // Charger les réservations (paginées)
      fetchBookings(1);
      fetchMonthlyStats();

      // Charger les voitures
      fetch(`${API_URL}/cars`)
        .then(res => res.json())
        .then(data => {
          const mappedCars = data.map((c: any) => {
            let parsedFeats = c.features;
            if (typeof c.features === 'string') {
              try { parsedFeats = JSON.parse(c.features); } catch (e) { parsedFeats = []; }
            }
            return {
              id: c.id.toString(),
              brand: c.brand,
              model: c.model,
              price: parseFloat(c.price_per_day),
              price_24h: c.price_24h ? parseFloat(c.price_24h) : undefined,
              price_48h: c.price_48h ? parseFloat(c.price_48h) : undefined,
              price_48h_wk: c.price_48h_wk ? parseFloat(c.price_48h_wk) : undefined,
              price_72h_wk: c.price_72h_wk ? parseFloat(c.price_72h_wk) : undefined,
              price_mon_fri: c.price_mon_fri ? parseFloat(c.price_mon_fri) : undefined,
              weekendPrice: c.weekend_price ? parseFloat(c.weekend_price) : undefined,
              weeklyPrice: c.weekly_price ? parseFloat(c.weekly_price) : undefined,
              monthlyPrice: c.monthly_price ? parseFloat(c.monthly_price) : undefined,
              isAvailable: Boolean(c.is_available),
              imageUrl: c.image_url || '',
              image_url: c.image_url || '',
              tag: c.tag || undefined,
              color: c.color || undefined,
              licensePlate: c.license_plate || undefined,
              caution_amount: c.caution_amount !== null && c.caution_amount !== undefined ? parseInt(c.caution_amount) : undefined,
              min_license_years: c.min_license_years !== null && c.min_license_years !== undefined ? parseInt(c.min_license_years) : undefined,
              description: c.description || undefined,
              features: Array.isArray(parsedFeats) ? parsedFeats : [],
              has_promo: enabled(c.has_promo),
              promo_type: c.promo_type || 'percentage',
              promo_value: c.promo_value !== null && c.promo_value !== undefined ? parseFloat(c.promo_value) : 0,
            };
          });
          const sortedCars = mappedCars.sort((a: any, b: any) => Number(b.isAvailable) - Number(a.isAvailable));
          setCars(Array.isArray(data) ? sortedCars : []);
        })
        .catch(err => {
          console.error('Erreur chargement voitures:', err);
          setCars([]);
        });

      // Charger les utilisateurs
      fetch(`${API_URL}/users`)
        .then(res => res.json())
        .then(data => setUsers(Array.isArray(data) ? data : []))
        .catch(err => {
          console.error('Erreur chargement utilisateurs:', err);
          setUsers([]);
        });

      // Charger les documents
      fetch(`${API_URL}/documents`)
        .then(res => res.json())
        .then(data => {
          const mappedDocs = data.map((d: any) => ({
            id: d.id.toString(),
            user_id: d.user_id.toString(),
            userId: d.user_id.toString(),
            type: d.document_type,
            fileName: d.file_name,
            fileUrl: d.file_path,
            uploadedAt: d.created_at,
            status: d.is_verified ? "verified" : (d.rejection_reason ? "rejected" : "pending"),
            rejectionReason: d.rejection_reason
          }));
          setUserDocuments(Array.isArray(data) ? mappedDocs : []);
        })
        .catch(err => {
          console.error('Erreur chargement documents:', err);
          setUserDocuments([]);
        });

      // Charger les messages de contact
      fetch(`${API_URL}/contact`)
        .then(res => res.json())
        .then(data => setContactMessages(Array.isArray(data) ? data : []))
        .catch(err => {
          console.error('Erreur chargement messages:', err);
          setContactMessages([]);
        });

      // Charger les réglages
      fetch(`${API_URL}/settings`)
        .then(res => res.json())
        .then(data => {
          if (data && Object.keys(data).length > 0) {
            setCompanySettings(prev => ({ ...prev, ...data }));
          }
        })
        .catch(err => console.error('Erreur chargement réglages:', err));

      // Charger les demandes de modification
      fetch(`${API_URL}/bookings/modifications/all`)
        .then(res => res.json())
        .then(data => {
          if (Array.isArray(data)) {
            const mappedModifications = data.map((m: any) => ({
              id: m.id.toString(),
              bookingId: m.booking_id.toString(),
              requestedBy: m.requested_by.toString(),
              requestedAt: m.created_at,
              changes: m.changes,
              status: m.status,
              rejectionReason: m.rejection_reason,
              is_admin_proposal: m.is_admin_proposal
            }));
            setModificationRequests(mappedModifications);
          }
        })
        .catch(err => {
          console.error('Erreur chargement modifications:', err);
          setModificationRequests([]);
        });

      // Charger les codes promo sans masquer une indisponibilité de l'API.
      fetch(`${API_URL}/promo-codes`)
        .then(async res => {
          const data = await readApiResponse<any>(res);
          if (!res.ok) throw new Error(data.error || 'Impossible de charger les codes promotionnels.');
          setPromoCodes(Array.isArray(data) ? data : []);
          setPromoCodesError("");
        })
        .catch(err => {
          setPromoCodesError(err.message || 'Impossible de charger les codes promotionnels.');
          setPromoCodes([]);
        });
    }
  }, [isAuthenticated]);

  const fetchMonthlyStats = (excludeOwnerOverride?: boolean) => {
    setStatsLoading(true);
    setStatsError(null);
    const query =
      typeof excludeOwnerOverride === "boolean"
        ? `?excludeOwner=${excludeOwnerOverride}`
        : "";
    fetch(`${API_URL}/bookings/stats/monthly${query}`)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then(json => {
        const data: MonthlyStat[] = Array.isArray(json?.data) ? json.data : [];
        setMonthlyStats(data);
        const confirmedCount = Number(json?.totals?.confirmedCount) || data.reduce((s, m) => s + (Number(m.confirmedCount) || 0), 0);
        const revenue = Number(json?.totals?.revenue) || data.reduce((s, m) => s + (Number(m.revenue) || 0), 0);
        const totalBookings = Number(json?.totals?.totalBookings) || data.reduce((s, m) => s + (Number(m.totalBookings) || 0), 0);
        const averageBasket = Number(json?.totals?.averageBasket) || (confirmedCount > 0 ? Math.round(revenue / confirmedCount) : 0);
        setStatsTotals({ revenue, confirmedCount, totalBookings, averageBasket });

        if (typeof json?.excludeOwner === "boolean") {
          setExcludeOwnerStats(json.excludeOwner);
          setCompanySettings((prev: any) => ({
            ...prev,
            exclude_owner_from_stats: String(json.excludeOwner),
          }));
        }

        if (json?.ownerSummary || json?.ownerEmail || json?.ownerName) {
          setOwnerStatsInfo({
            ownerName: json.ownerName || "Clarence Ntone",
            ownerEmail: json.ownerEmail || "choptalocservice@gmail.com",
            totalBookings: Number(json?.ownerSummary?.totalBookings) || 0,
            confirmedCount: Number(json?.ownerSummary?.confirmedCount) || 0,
            revenue: Number(json?.ownerSummary?.revenue) || 0,
          });
        }

        if (json?.statusCounts) {
          setStatsStatusCounts({
            pending: Number(json.statusCounts.pending) || 0,
            confirmed: Number(json.statusCounts.confirmed) || 0,
            cancelled: Number(json.statusCounts.cancelled) || 0,
            completed: Number(json.statusCounts.completed) || 0,
          });
        }

        if (json?.vehicleStats && typeof json.vehicleStats === "object") {
          setStatsVehicleStats(json.vehicleStats);
        }
      })
      .catch(err => {
        console.error('Erreur chargement statistiques:', err);
        setMonthlyStats([]);
        setStatsError("Impossible de charger les statistiques.");
      })
      .finally(() => setStatsLoading(false));
  };

  const handleToggleExcludeOwnerStats = async (nextValue: boolean) => {
    setExcludeOwnerStats(nextValue);
    setCompanySettings((prev: any) => ({
      ...prev,
      exclude_owner_from_stats: String(nextValue),
    }));
    fetchMonthlyStats(nextValue);

    try {
      const response = await fetch(`${API_URL}/settings/batch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exclude_owner_from_stats: String(nextValue) }),
      });
      if (response.ok) {
        await refreshSettings();
      }
    } catch (err) {
      console.error('Erreur sauvegarde option exclusion propriétaire:', err);
    }
  };

  const fetchBookings = (page: number) => {
    fetch(`${API_URL}/bookings?page=${page}&limit=${BOOKING_LIMIT}`)
      .then(res => res.json())
      .then(resData => {
        const { data, pagination } = resData || {};
        if (!Array.isArray(data)) {
          setBookings([]);
          return;
        }
        const mappedBookings = data.map((b: any) => ({
          id: b.id.toString(),
          carId: b.car_id.toString(),
          carBrand: b.brand || '',
          carModel: b.model || '',
          userName: [b.first_name, b.last_name].filter(Boolean).join(' ') || '',
          userEmail: b.email || '',
          userPhone: b.phone || '',
          userId: b.user_id?.toString(),
          startDate: typeof b.start_date === 'string'
            ? b.start_date.slice(0, 10)
            : new Date(b.start_date).toISOString().slice(0, 10),
          endDate: typeof b.end_date === 'string'
            ? b.end_date.slice(0, 10)
            : new Date(b.end_date).toISOString().slice(0, 10),
          pickupTime: b.pickup_time || undefined,
          dropoffTime: b.dropoff_time || undefined,
          pickupLocation: b.pickup_location || undefined,
          dropoffLocation: b.dropoff_location || undefined,
          totalPrice: b.total_price,
          status: b.status,
          createdAt: b.created_at,
          notes: b.notes,
        }));
        setBookings(mappedBookings);
        setBookingPage(pagination?.page || 1);
        setBookingTotal(pagination?.total || 0);
        setBookingPages(pagination?.pages || 1);
      })
      .catch(err => {
        console.error('Erreur chargement réservations:', err);
        setBookings([]);
      });
  };

  const updateDocumentStatus = async (docId: string, status: string, rejectionReason?: string) => {
    try {
      const response = await fetch(`${API_URL}/documents/${docId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, rejectionReason })
      });
      if (response.ok) {
        setUserDocuments(prev => prev.map(d => d.id === docId ? { ...d, status, rejectionReason } : d));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleShowUnavailableCarsChange = (value: boolean) => {
    setShowUnavailableCarsSetting(value);
    localStorage.setItem('showUnavailableCars', value.toString());
  };

  // Vérifier si l'utilisateur a le rôle admin
  const isAdmin = user?.role === "admin";

  const updateBookingStatus = async (bookingId: string, newStatus: Booking["status"]) => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return;
    
    // Si on essaie de confirmer une réservation, vérifier les conflits
    if (newStatus === "confirmed") {
      const conflicts = bookings.filter(b => 
        b.id !== bookingId &&
        b.status === "confirmed" &&
        b.carId === booking.carId &&
        ((b.startDate <= booking.endDate && b.endDate >= booking.startDate))
      );
      
      if (conflicts.length > 0) {
        const conflictList = conflicts.map(c => 
          `• Réservation du ${c.startDate} au ${c.endDate} (ID: ${c.id})`
        ).join('\n');
        
        alert(`⚠️ ATTENTION - CONFLIT DE RÉSERVATION\n\nCette réservation empiète sur les dates suivantes déjà acceptées :\n\n${conflictList}\n\nVeuillez vérifier avant de confirmer.`);
        return;
      }
    }
    
    try {
      const response = await fetch(`${API_URL}/bookings/${bookingId}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: newStatus })
      });
      
      if (response.ok) {
        const updatedBookings = bookings.map(b => 
          b.id === bookingId ? { ...b, status: newStatus } : b
        );
        setBookings(updatedBookings);
        
        // Si la réservation est confirmée, bloquer les dates dans le calendrier
        if (newStatus === "confirmed" && booking) {
          blockDatesForBooking(booking.carId, booking.startDate, booking.endDate, booking.dropoffTime);
        }

        fetchMonthlyStats(excludeOwnerStats);
      } else {
        console.error('Erreur mise à jour statut réservation');
      }
    } catch (error) {
      console.error('Erreur API:', error);
    }
  };

  const deleteBooking = async (bookingId: string) => {
    if (confirm("Êtes-vous sûr de vouloir supprimer cette réservation ?")) {
      try {
        const response = await fetch(`${API_URL}/bookings/${bookingId}`, {
          method: 'DELETE'
        });
        
        if (response.ok) {
          const updatedBookings = bookings.filter(b => b.id !== bookingId);
          setBookings(updatedBookings);
          fetchMonthlyStats(excludeOwnerStats);
        } else {
          console.error('Erreur suppression réservation');
        }
      } catch (error) {
        console.error('Erreur API:', error);
      }
    }
  };

  const toggleCarAvailability = async (carId: string) => {
    const car = cars.find(c => c.id === carId);
    if (!car) return;
    
    const newAvailability = !car.isAvailable;
    
    try {
      // Appeler l'API pour mettre à jour la disponibilité
      const response = await fetch(`${API_URL}/cars/${carId}/availability`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_available: newAvailability })
      });
      
      if (response.ok) {
        const updatedCars = cars.map(c => 
          c.id === carId ? { ...c, isAvailable: newAvailability } : c
        );
        setCars(updatedCars);
      } else {
        console.error('Erreur mise à jour disponibilité');
      }
    } catch (error) {
      console.error('Erreur API:', error);
    }
  };

  const getStatusColor = (status: Booking["status"]) => {
    switch (status) {
      case "pending": return "bg-yellow-500";
      case "confirmed": return "bg-green-500";
      case "cancelled": return "bg-red-500";
      case "completed": return "bg-blue-500";
      default: return "bg-gray-500";
    }
  };

  const getStatusLabel = (status: Booking["status"]) => {
    switch (status) {
      case "pending": return "En attente";
      case "confirmed": return "Confirmée";
      case "cancelled": return "Annulée";
      case "completed": return "Terminée";
      default: return status;
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4" />
          <p className="text-muted-foreground">Chargement...</p>
        </div>
      </div>
    );
  }

  // Rediriger vers la page de connexion si non connecté ou non admin
  if (!isAuthenticated || !isAdmin) {
    navigate("/client-auth");
    return null;
  }

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Header Admin - Open Design Premium */}
      <header className="border-b border-border/40 bg-card/70 backdrop-blur-xl sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 md:px-8 py-3.5 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Button 
              onClick={() => navigate("/")} 
              variant="outline" 
              size="sm"
              className="gap-2 rounded-xl text-xs font-semibold border-border/60 hover:bg-secondary/80 hover:text-primary transition-all"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Retour au site</span>
            </Button>
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse shadow-sm shadow-emerald-500/50" />
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base md:text-lg font-black tracking-tight text-foreground">ChopTaLoc</h1>
                  <span className="px-2 py-0.5 rounded-md bg-primary/10 text-primary text-[10px] font-black uppercase tracking-wider border border-primary/20">
                    Console Admin
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground hidden sm:block">
                  Gestion centralisée de la flotte, tarifs et réservations
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden lg:flex items-center gap-2 text-xs text-muted-foreground bg-secondary/50 px-3 py-1.5 rounded-xl border border-border/50">
              <span className="font-semibold text-foreground">{user?.email || "Administrateur"}</span>
            </div>
            <Button 
              onClick={logout} 
              variant="ghost" 
              size="sm"
              className="gap-2 rounded-xl text-xs font-semibold text-muted-foreground hover:text-red-400 hover:bg-red-500/10 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </Button>
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 md:px-8 py-6 md:py-8 space-y-6">
        {/* Quick Stats Banner - Open Design */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
          <div className="p-4 rounded-2xl bg-card/60 backdrop-blur-md border border-border/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Demandes en attente</p>
              <p className="text-xl md:text-2xl font-black text-foreground mt-0.5">
                {bookings.filter(b => b.status === "pending").length + modificationRequests.filter(m => m.status === "pending").length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-500">
              <Calendar className="w-5 h-5" />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card/60 backdrop-blur-md border border-border/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Véhicules en flotte</p>
              <p className="text-xl md:text-2xl font-black text-foreground mt-0.5">
                {cars.length} <span className="text-xs font-normal text-muted-foreground">({cars.filter(c => c.isAvailable).length} dispo)</span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center text-primary">
              <Car className="w-5 h-5" />
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card/60 backdrop-blur-md border border-border/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Véhicules en Promo</p>
              <p className="text-xl md:text-2xl font-black text-orange-400 mt-0.5">
                {cars.filter(c => c.has_promo && c.promo_value).length} <span className="text-xs font-normal text-muted-foreground">actif(s)</span>
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-orange-500/10 flex items-center justify-center text-orange-400">
              🔥
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-card/60 backdrop-blur-md border border-border/50 flex items-center justify-between shadow-sm">
            <div>
              <p className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">Messages non lus</p>
              <p className="text-xl md:text-2xl font-black text-foreground mt-0.5">
                {contactMessages.filter(m => !m.is_read).length}
              </p>
            </div>
            <div className="w-10 h-10 rounded-xl bg-blue-500/10 flex items-center justify-center text-blue-400">
              <FileText className="w-5 h-5" />
            </div>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-6">
          <TabsList className="flex flex-wrap w-full lg:w-auto h-auto p-1.5 bg-card/80 backdrop-blur-md rounded-2xl border border-border/50 gap-1">
            <TabsTrigger 
              value="bookings" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <Calendar className="w-4 h-4" />
              <span>Réservations</span>
              {(bookings.filter(b => b.status === "pending").length + modificationRequests.filter(m => m.status === "pending").length) > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-bold">
                  {bookings.filter(b => b.status === "pending").length + modificationRequests.filter(m => m.status === "pending").length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger 
              value="cars" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <Car className="w-4 h-4" />
              <span>Véhicules</span>
              {cars.filter(c => c.has_promo && c.promo_value).length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-orange-500 text-white text-[10px] font-bold">
                  {cars.filter(c => c.has_promo && c.promo_value).length} promo
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger 
              value="users" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <Users className="w-4 h-4" />
              <span>Utilisateurs</span>
            </TabsTrigger>
            <TabsTrigger 
              value="global-calendar" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <Calendar className="w-4 h-4" />
              <span className="hidden sm:inline">Calendrier Global</span>
              <span className="sm:hidden">Calendrier</span>
            </TabsTrigger>
            <TabsTrigger 
              value="messages" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <FileText className="w-4 h-4" />
              <span>Messagerie</span>
              {contactMessages.filter(m => !m.is_read).length > 0 && (
                <span className="ml-1 px-1.5 py-0.2 rounded-full bg-red-500 text-white text-[10px] font-bold">
                  {contactMessages.filter(m => !m.is_read).length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger 
              value="settings" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <Settings className="w-4 h-4" />
              <span>Réglages</span>
            </TabsTrigger>
            <button type="button" onClick={() => { setSettingsActiveCategory('promo_codes'); setActiveTab('settings'); }} className="flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold hover:bg-secondary transition-all">
              <TrendingUp className="w-4 h-4" /> Codes promo
            </button>
            <TabsTrigger 
              value="stats" 
              className="gap-2 relative rounded-xl px-3.5 py-2 text-xs md:text-sm font-semibold data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md transition-all"
            >
              <DollarSign className="w-4 h-4" />
              <span>Statistiques</span>
            </TabsTrigger>
          </TabsList>

          {/* Tab Réservations */}
          <TabsContent value="bookings" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg md:text-xl font-semibold">Gestion des réservations</h2>
              <div className="flex items-center gap-2 md:gap-3">
                <Badge variant="secondary" className="text-xs md:text-sm">{bookings.length} réservation(s)</Badge>
                <Button onClick={() => setShowAddBooking(!showAddBooking)} className="gap-2 text-xs md:text-sm py-2 md:py-2">
                  {showAddBooking ? <X className="w-4 h-4" /> : <Edit className="w-4 h-4" />}
                  <span className="hidden md:inline">{showAddBooking ? 'Fermer' : 'Ajouter une réservation'}</span>
                  <span className="md:hidden">{showAddBooking ? 'Fermer' : 'Ajouter'}</span>
                </Button>
              </div>
            </div>

            {/* Sous-onglets pour les réservations */}
            <Tabs value={activeBookingSubTab} onValueChange={(value) => setActiveBookingSubTab(value as "new" | "modifications")} className="space-y-4">
              <TabsList>
                <TabsTrigger value="new">Nouvelles demandes</TabsTrigger>
                <TabsTrigger value="modifications">Demandes de modification</TabsTrigger>
              </TabsList>

              <TabsContent value="new" className="space-y-4">

            {/* Formulaire d'ajout de réservation manuelle */}
            {showAddBooking && (
              <Card>
                <CardHeader>
                  <CardTitle>Ajouter une réservation manuelle</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-sm font-medium mb-2 block">Nom du client</label>
                      <Input id="new-booking-name" placeholder="ex: Jean Dupont" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Email</label>
                      <Input id="new-booking-email" type="email" placeholder="ex: jean@email.com" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Téléphone</label>
                      <Input id="new-booking-phone" placeholder="ex: 0612345678" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Véhicule</label>
                      <select id="new-booking-car" className="w-full px-3 py-2 border rounded-md">
                        {cars.map(car => (
                          <option key={car.id} value={car.id}>
                            {car.brand} {car.model}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Date de début</label>
                      <Input id="new-booking-start" type="date" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Date de fin</label>
                      <Input id="new-booking-end" type="date" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Heure de récupération</label>
                      <Input id="new-booking-pickup-time" type="time" defaultValue="10:00" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Heure de retour</label>
                      <Input id="new-booking-dropoff-time" type="time" defaultValue="10:00" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Numéro de permis</label>
                      <Input id="new-booking-license" placeholder="ex: 123456789012" />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-2 block">Date du permis</label>
                      <Input id="new-booking-license-date" type="date" />
                    </div>
                    <div className="md:col-span-2">
                      <label className="text-sm font-medium mb-2 block">Notes</label>
                      <Input id="new-booking-notes" placeholder="Notes additionnelles..." />
                    </div>
                  </div>
                  <Button 
                    className="mt-4"
                    onClick={async () => {
                      const name = (document.getElementById('new-booking-name') as HTMLInputElement).value;
                      const email = (document.getElementById('new-booking-email') as HTMLInputElement).value;
                      const phone = (document.getElementById('new-booking-phone') as HTMLInputElement).value;
                      const carId = (document.getElementById('new-booking-car') as HTMLSelectElement).value;
                      const startDate = (document.getElementById('new-booking-start') as HTMLInputElement).value;
                      const endDate = (document.getElementById('new-booking-end') as HTMLInputElement).value;
                      const pickupTime = (document.getElementById('new-booking-pickup-time') as HTMLInputElement).value;
                      const dropoffTime = (document.getElementById('new-booking-dropoff-time') as HTMLInputElement).value;
                      const licenseNumber = (document.getElementById('new-booking-license') as HTMLInputElement).value;
                      const licenseDate = (document.getElementById('new-booking-license-date') as HTMLInputElement).value;
                      const notes = (document.getElementById('new-booking-notes') as HTMLInputElement).value;

                      if (name && email && phone && carId && startDate && endDate) {
                        const car = cars.find(c => c.id === carId);
                        if (!car) return;

                        const days = Math.ceil((new Date(endDate).getTime() - new Date(startDate).getTime()) / (1000 * 60 * 60 * 24)) + 1;
                        const totalPrice = days * car.price;

                        try {
                          const response = await fetch(`${API_URL}/bookings`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({
                              car_id: carId,
                              user_id: null,
                              start_date: startDate,
                              end_date: endDate,
                              pickup_time: pickupTime,
                              dropoff_time: dropoffTime,
                              total_price: totalPrice,
                              status: 'confirmed',
                              notes: notes,
                              driver_license_number: licenseNumber,
                              driver_license_date: licenseDate,
                              pickup_location: 'Réservation manuelle',
                              dropoff_location: 'Réservation manuelle',
                              first_name: name,
                              email: email,
                              phone: phone
                            })
                          });

                          if (response.ok) {
                            const result = await response.json();
                            const newBooking: Booking = {
                              id: result.insertId.toString(),
                              carId,
                              carBrand: car.brand,
                              carModel: car.model,
                              userName: name,
                              userEmail: email,
                              userPhone: phone,
                              startDate,
                              endDate,
                              pickupTime,
                              dropoffTime,
                              totalPrice,
                              status: 'confirmed',
                              driverLicenseNumber: licenseNumber,
                              driverLicenseDate: licenseDate,
                              pickupLocation: 'Réservation manuelle',
                              dropoffLocation: 'Réservation manuelle',
                              notes,
                              createdAt: new Date().toISOString()
                            };

                            const updatedBookings = [...bookings, newBooking];
                            setBookings(updatedBookings);
                            
                            // Bloquer les dates dans le calendrier
                            blockDatesForBooking(carId, startDate, endDate, dropoffTime);

                            alert('Réservation ajoutée avec succès !');

                            // Reset form
                            (document.getElementById('new-booking-name') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-email') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-phone') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-start') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-end') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-pickup-time') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-dropoff-time') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-license') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-license-date') as HTMLInputElement).value = '';
                            (document.getElementById('new-booking-notes') as HTMLInputElement).value = '';
                            
                            setShowAddBooking(false);
                          } else {
                            alert('Erreur lors de l\'ajout de la réservation');
                          }
                        } catch (error) {
                          console.error('Erreur API:', error);
                          alert('Erreur lors de l\'ajout de la réservation');
                        }
                      } else {
                        alert('Veuillez remplir tous les champs obligatoires');
                      }
                    }}
                  >
                    Ajouter la réservation
                  </Button>
                </CardContent>
              </Card>
            )}

            {bookings.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground">Aucune réservation pour le moment</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {bookings.map((booking) => (
                  <Card key={booking.id} className={booking.status === 'pending' ? 'border-orange-500 shadow-md bg-orange-50/10' : ''}>
                    <CardContent className="p-4 md:p-6">
                      <div className="flex flex-col gap-6">
                        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                          <div className="flex items-center gap-3">
                            <div className={`w-12 h-12 rounded-full flex items-center justify-center ${booking.status === 'pending' ? 'bg-orange-500/10' : 'bg-primary/10'}`}>
                              <Car className={`w-6 h-6 ${booking.status === 'pending' ? 'text-orange-500' : 'text-primary'}`} />
                            </div>
                            <div>
                              <div className="flex items-center gap-2 mb-1">
                                <h3 className="font-bold text-lg">
                                  {booking.carBrand} {booking.carModel}
                                </h3>
                                <Badge className={getStatusColor(booking.status)}>
                                  {getStatusLabel(booking.status)}
                                </Badge>
                              </div>
                              <p className="text-sm font-medium text-muted-foreground">
                                Dates: {new Date(booking.startDate).toLocaleDateString('fr-FR')} au {new Date(booking.endDate).toLocaleDateString('fr-FR')} • {booking.totalPrice}€
                              </p>
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 bg-secondary/20 rounded-xl p-4">
                          <div className="flex items-start gap-3">
                            <div className="w-8 h-8 rounded-full bg-secondary flex items-center justify-center shrink-0">
                              <User className="w-4 h-4 text-muted-foreground" />
                            </div>
                            <div className="text-sm">
                              <p className="font-semibold">{booking.userName}</p>
                              <p className="text-muted-foreground">{booking.userEmail}</p>
                              <p className="text-muted-foreground">{booking.userPhone}</p>
                            </div>
                          </div>
                          
                          {booking.notes && (
                            <div className="text-sm border-l-2 pl-3">
                              <p className="font-semibold text-muted-foreground mb-1">Notes du client :</p>
                              <p className="italic text-muted-foreground">{booking.notes}</p>
                            </div>
                          )}
                        </div>
                        
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-3 border-t">
                          <Button
                            size="sm"
                            variant="ghost"
                            className="gap-1 p-2 h-8 text-xs hover:bg-secondary"
                            onClick={() => {
                              setActiveTab("users");
                              setSearchTerm(booking.userEmail || "");
                              setTimeout(() => {
                                const userCard = document.getElementById(`user-card-${booking.userId}`);
                                if (userCard) {
                                  userCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                  setExpandedUser(booking.userId?.toString() || null);
                                }
                              }, 100);
                            }}
                          >
                            <User className="w-3 h-3" />
                            <span className="hidden lg:inline">Voir profil</span>
                          </Button>
                          
                          <Button
                            size="sm"
                            variant="ghost"
                            className="gap-1 p-2 h-8 text-xs text-blue-600 hover:bg-blue-50"
                            onClick={() => {
                              setSelectedBookingForMod(booking);
                              setModProposalForm({
                                startDate: booking.startDate,
                                endDate: booking.endDate,
                                pickupTime: booking.pickupTime || "10:00",
                                dropoffTime: booking.dropoffTime || "10:00",
                                pickupLocation: booking.pickupLocation || "Récupération sur place",
                                dropoffLocation: booking.dropoffLocation || "Récupération sur place",
                                notes: booking.notes || ""
                              });
                              setShowProposeMod(true);
                            }}
                          >
                            <Edit className="w-3 h-3" />
                            <span className="hidden lg:inline">Proposer modif.</span>
                          </Button>
                          
                          <div className="flex flex-row sm:flex-col gap-2 w-full sm:w-auto">
                            {booking.status === "pending" && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => updateBookingStatus(booking.id, "confirmed")}
                                  className="gap-2 text-xs md:text-sm flex-1 sm:flex-none"
                                >
                                  <Check className="w-4 h-4" />
                                  <span className="hidden md:inline">Confirmer</span>
                                  <span className="md:hidden">Confirmer</span>
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => updateBookingStatus(booking.id, "cancelled")}
                                  className="gap-2 text-xs md:text-sm flex-1 sm:flex-none"
                                >
                                  <XCircle className="w-4 h-4" />
                                  <span className="hidden md:inline">Refuser</span>
                                  <span className="md:hidden">Refuser</span>
                                </Button>
                              </>
                            )}
                            {booking.status === "confirmed" && (
                              <Button
                                size="sm"
                                onClick={() => updateBookingStatus(booking.id, "completed")}
                                className="gap-2 text-xs md:text-sm flex-1 sm:flex-none"
                              >
                                <Check className="w-4 h-4" />
                                <span className="hidden md:inline">Marquer terminée</span>
                                <span className="md:hidden">Terminer</span>
                              </Button>
                            )}
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => deleteBooking(booking.id)}
                              className="gap-2 text-xs md:text-sm flex-1 sm:flex-none"
                            >
                              <Trash2 className="w-4 h-4" />
                              <span className="hidden md:inline">Supprimer</span>
                              <span className="md:hidden">Supprimer</span>
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
                
                {/* Pagination Controls */}
                {bookingPages > 1 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mt-6 pt-4 border-t">
                    <p className="text-xs md:text-sm text-muted-foreground text-center sm:text-left">
                      Page {bookingPage} sur {bookingPages} (Total: {bookingTotal})
                    </p>
                    <div className="flex gap-2 justify-center sm:justify-start">
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={bookingPage === 1}
                        onClick={() => fetchBookings(bookingPage - 1)}
                        className="text-xs md:text-sm"
                      >
                        Précédent
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={bookingPage === bookingPages}
                        onClick={() => fetchBookings(bookingPage + 1)}
                        className="text-xs md:text-sm"
                      >
                        Suivant
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
            </TabsContent>

            <TabsContent value="modifications" className="space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-semibold">Demandes de modification</h3>
                  <Badge variant="secondary">{modificationRequests.length} demande(s)</Badge>
                </div>

                {modificationRequests.length === 0 ? (
                  <Card>
                    <CardContent className="py-12 text-center">
                      <p className="text-muted-foreground">Aucune demande de modification pour le moment</p>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-4">
                    {modificationRequests.map((request) => {
                      const booking = bookings.find(b => b.id === request.bookingId);
                      return (
                        <Card key={request.id}>
                          <CardContent className="p-6">
                            <div className="space-y-4">
                              <div className="flex items-center justify-between">
                                <div>
                                  <h4 className="font-semibold">
                                    Modification de {booking?.carBrand} {booking?.carModel}
                                  </h4>
                                  <p className="text-sm text-muted-foreground">
                                    {request.is_admin_proposal 
                                      ? <span className="text-blue-600 font-semibold italic">Proposition envoyée par l'agence</span>
                                      : `Demandé par: ${users.find(u => u.id === request.requestedBy)?.firstName || 'Client'} ${users.find(u => u.id === request.requestedBy)?.lastName || ''}`}
                                  </p>
                                </div>
                                <Badge variant={
                                  request.status === "approved" ? "default" : 
                                  request.status === "rejected" ? "destructive" : "secondary"
                                }>
                                  {request.status === "approved" ? "Approuvée" : 
                                   request.status === "rejected" ? "Refusée" : "En attente"}
                                </Badge>
                              </div>

                              <div className="grid md:grid-cols-2 gap-4 text-sm">
                                <div>
                                  <p className="text-muted-foreground">Date de demande</p>
                                  <p>{new Date(request.requestedAt).toLocaleDateString("fr-FR")}</p>
                                </div>
                                {request.status === "rejected" && request.rejectionReason && (
                                  <div>
                                    <p className="text-muted-foreground">Raison du refus</p>
                                    <p className="text-destructive">{request.rejectionReason}</p>
                                  </div>
                                )}
                              </div>

                              <div>
                                <p className="text-muted-foreground mb-2">Modifications demandées :</p>
                                <div className="bg-secondary/30 p-3 rounded-lg">
                                  {Object.entries(request.changes).map(([key, value]) => (
                                    <div key={key} className="text-sm">
                                      <strong>{key}:</strong> {JSON.stringify(value)}
                                    </div>
                                  ))}
                                </div>
                              </div>

                              {request.status === "pending" && (
                                <div className="flex gap-2">
                                  <Button
                                    size="sm"
                                    onClick={async () => {
                                      // Appliquer les modifications à la réservation
                                      if (booking) {
                                        try {
                                          // 1. Mettre à jour la réservation
                                          const updateBookingRes = await fetch(`${API_URL}/bookings/${booking.id}`, {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify(request.changes)
                                          });
                                          
                                          if (updateBookingRes.ok) {
                                            // 2. Mettre à jour le statut de la demande de modification
                                            const updateRequestRes = await fetch(`${API_URL}/bookings/modifications/${request.id}/status`, {
                                              method: 'PUT',
                                              headers: { 'Content-Type': 'application/json' },
                                              body: JSON.stringify({ status: 'approved' })
                                            });

                                            if (updateRequestRes.ok) {
                                              const updatedBookings = bookings.map(b =>
                                                b.id === request.bookingId ? { ...b, ...request.changes } : b
                                              );
                                              setBookings(updatedBookings);
                                              
                                              const updatedRequests = modificationRequests.map(r =>
                                                r.id === request.id ? { ...r, status: "approved" as const } : r
                                              );
                                              setModificationRequests(updatedRequests);
                                              alert("Modification approuvée avec succès !");
                                            } else {
                                              alert("Erreur lors du changement de statut de la demande");
                                            }
                                          } else {
                                            const errorData = await updateBookingRes.json();
                                            alert(`Erreur lors de la mise à jour de la réservation: ${errorData.error || ''}`);
                                          }
                                        } catch (error) {
                                          console.error('Erreur API:', error);
                                          alert("Erreur lors de l'approbation");
                                        }
                                      }
                                    }}
                                  >
                                    Approuver
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant="destructive"
                                    onClick={async () => {
                                      const reason = prompt("Raison du refus :");
                                      if (reason) {
                                        try {
                                          const response = await fetch(`${API_URL}/bookings/modifications/${request.id}/status`, {
                                            method: 'PUT',
                                            headers: { 'Content-Type': 'application/json' },
                                            body: JSON.stringify({ status: 'rejected', rejectionReason: reason })
                                          });

                                          if (response.ok) {
                                            const updatedRequests = modificationRequests.map(r =>
                                              r.id === request.id ? { ...r, status: "rejected" as const, rejectionReason: reason } : r
                                            );
                                            setModificationRequests(updatedRequests);
                                            alert("Modification refusée");
                                          } else {
                                            alert("Erreur lors du refus");
                                          }
                                        } catch (error) {
                                          console.error('Erreur API:', error);
                                          alert("Erreur lors du refus");
                                        }
                                      }
                                    }}
                                  >
                                    Refuser
                                  </Button>
                                </div>
                              )}
                            </div>
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </TabsContent>

          {/* Tab Véhicules */}
          <TabsContent value="cars" className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-lg md:text-xl font-semibold">Gestion des véhicules</h2>
              <div className="flex items-center gap-2 md:gap-3">
                <Badge variant="secondary" className="text-xs md:text-sm">{cars.length} véhicule(s)</Badge>
                <Button onClick={() => setShowAddCar(!showAddCar)} className="gap-2 text-xs md:text-sm py-2 md:py-2">
                  {showAddCar ? <X className="w-4 h-4" /> : <Edit className="w-4 h-4" />}
                  <span className="hidden md:inline">{showAddCar ? 'Fermer' : 'Ajouter un véhicule'}</span>
                  <span className="md:hidden">{showAddCar ? 'Fermer' : 'Ajouter'}</span>
                </Button>
              </div>
            </div>

            {/* Formulaire d'ajout de voiture */}
            {showAddCar && (
              <Card className="border-primary/20 bg-card">
                <CardHeader>
                  <CardTitle className="text-xl flex items-center gap-2">
                    <Car className="w-5 h-5 text-primary" /> Ajouter un nouveau véhicule
                  </CardTitle>
                  <CardDescription>Remplissez les informations du véhicule et importez son image</CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {/* Drag and Drop d'image */}
                  <div>
                    <label className="text-sm font-medium mb-2 block">Image du véhicule (Glisser-Déposer ou Parcourir)</label>
                    <div 
                      className="border-2 border-dashed border-primary/30 hover:border-primary rounded-xl p-6 text-center cursor-pointer transition-colors bg-secondary/10 flex flex-col items-center justify-center relative min-h-[160px]"
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                          const file = e.dataTransfer.files[0];
                          if (file.type.startsWith('image/')) {
                            const reader = new FileReader();
                            reader.onload = (uploadEvent) => {
                              const result = uploadEvent.target?.result as string;
                              setNewCarImagePreview(result);
                              setNewCarForm(prev => ({ ...prev, image_url: result }));
                            };
                            reader.readAsDataURL(file);
                          } else {
                            alert("Veuillez déposer un fichier image valide (PNG, JPG, WEBP)");
                          }
                        }
                      }}
                      onClick={() => {
                        const fileInput = document.getElementById('car-image-input-file') as HTMLInputElement;
                        if (fileInput) fileInput.click();
                      }}
                    >
                      <input 
                        id="car-image-input-file" 
                        type="file" 
                        accept="image/*" 
                        className="hidden"
                        onChange={(e) => {
                          if (e.target.files && e.target.files[0]) {
                            const file = e.target.files[0];
                            const reader = new FileReader();
                            reader.onload = (uploadEvent) => {
                              const result = uploadEvent.target?.result as string;
                              setNewCarImagePreview(result);
                              setNewCarForm(prev => ({ ...prev, image_url: result }));
                            };
                            reader.readAsDataURL(file);
                          }
                        }}
                      />

                      {newCarImagePreview ? (
                        <div className="relative group w-full max-w-xs h-40 rounded-lg overflow-hidden border">
                          <img src={newCarImagePreview} alt="Aperçu" className="w-full h-full object-cover" />
                          <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold">
                            Cliquer pour changer d'image
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <Upload className="w-10 h-10 text-primary mx-auto opacity-70" />
                          <p className="text-sm font-semibold">Glissez et déposez votre image ici</p>
                          <p className="text-xs text-muted-foreground">ou cliquez pour parcourir vos fichiers (PNG, JPG, WEBP)</p>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Informations de base */}
                  <div className="grid md:grid-cols-3 gap-4">
                    <div>
                      <label className="text-sm font-medium mb-1 block">Marque *</label>
                      <Input 
                        placeholder="ex: Renault" 
                        value={newCarForm.brand}
                        onChange={(e) => setNewCarForm({ ...newCarForm, brand: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">Modèle *</label>
                      <Input 
                        placeholder="ex: Clio V" 
                        value={newCarForm.model}
                        onChange={(e) => setNewCarForm({ ...newCarForm, model: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-sm font-medium mb-1 block">Badge / Tag</label>
                      <Input 
                        placeholder="ex: Disponible maintenant" 
                        value={newCarForm.tag}
                        onChange={(e) => setNewCarForm({ ...newCarForm, tag: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Grille Tarifaire Complète */}
                  <div className="space-y-3 pt-2 border-t">
                    <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                      <Euro className="w-4 h-4" /> Tarification & Forfaits
                    </h4>
                    
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix par jour par défaut (€) *</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 50" 
                          value={newCarForm.price_per_day}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_per_day: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 24H (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 60" 
                          value={newCarForm.price_24h}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_24h: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 48H classique (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 110" 
                          value={newCarForm.price_48h}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_48h: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 48H spécial WK (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 130" 
                          value={newCarForm.price_48h_wk}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_48h_wk: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 72H spécial WK (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 180" 
                          value={newCarForm.price_72h_wk}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_72h_wk: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix Lun. au Ven. (5j) (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 220" 
                          value={newCarForm.price_mon_fri}
                          onChange={(e) => setNewCarForm({ ...newCarForm, price_mon_fri: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 1 Semaine (7j) (€) <span className="text-muted-foreground font-normal">— laisser vide = Sur devis</span></label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="Sur devis si vide" 
                          value={newCarForm.weekly_price}
                          onChange={(e) => setNewCarForm({ ...newCarForm, weekly_price: e.target.value })}
                        />
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Prix 1 Mois (€) <span className="text-muted-foreground font-normal">— laisser vide = Sur devis</span></label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="Sur devis si vide" 
                          value={newCarForm.monthly_price}
                          onChange={(e) => setNewCarForm({ ...newCarForm, monthly_price: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Description & Options */}
                  <div className="space-y-3 pt-2 border-t">
                    <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                      <FileText className="w-4 h-4" /> Description & Équipements
                    </h4>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Description du véhicule</label>
                      <textarea
                        className="w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                        placeholder="ex: Audi RS3 Sportback, puissante et confortable, idéale pour vos longs trajets..."
                        value={newCarForm.description}
                        onChange={(e) => setNewCarForm({ ...newCarForm, description: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium mb-1 block">Options / Équipements <span className="text-muted-foreground font-normal">(appuyez Entrée pour ajouter)</span></label>
                      <div className="flex gap-2 mb-2">
                        <Input
                          placeholder="ex: GPS, Sièges chauffants, Toit ouvrant..."
                          value={newCarFeatureInput}
                          onChange={(e) => setNewCarFeatureInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && newCarFeatureInput.trim()) {
                              e.preventDefault();
                              if (!newCarFeatures.includes(newCarFeatureInput.trim())) {
                                setNewCarFeatures(prev => [...prev, newCarFeatureInput.trim()]);
                              }
                              setNewCarFeatureInput("");
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            if (newCarFeatureInput.trim() && !newCarFeatures.includes(newCarFeatureInput.trim())) {
                              setNewCarFeatures(prev => [...prev, newCarFeatureInput.trim()]);
                              setNewCarFeatureInput("");
                            }
                          }}
                        >+</Button>
                      </div>
                      {newCarFeatures.length > 0 && (
                        <div className="flex flex-wrap gap-2">
                          {newCarFeatures.map((f, i) => (
                            <span key={i} className="flex items-center gap-1 px-2 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20">
                              {f}
                              <button
                                type="button"
                                onClick={() => setNewCarFeatures(prev => prev.filter((_, idx) => idx !== i))}
                                className="hover:text-red-400 transition-colors ml-1"
                              >×</button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Caution & Conditions */}
                  <div className="space-y-3 pt-2 border-t">
                    <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                      <Shield className="w-4 h-4" /> Caution & Conditions
                    </h4>
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                      <div>
                        <label className="text-xs font-medium mb-1 block">Caution du véhicule (€)</label>
                        <Input 
                          type="number" 
                          min="0" 
                          placeholder="ex: 1500" 
                          value={newCarForm.caution_amount}
                          onChange={(e) => setNewCarForm({ ...newCarForm, caution_amount: e.target.value })}
                        />
                        <p className="text-xs text-muted-foreground mt-1">Vide = caution globale des réglages</p>
                      </div>
                      <div>
                        <label className="text-xs font-medium mb-1 block">Années de permis minimum</label>
                        <Input 
                          type="number" 
                          min="0" 
                          max="10" 
                          placeholder="ex: 2" 
                          value={newCarForm.min_license_years}
                          onChange={(e) => setNewCarForm({ ...newCarForm, min_license_years: e.target.value })}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Configuration de la Promotion */}
                  <div className="space-y-4 pt-3 border-t">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500">
                          🔥
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-foreground">Promotion sur ce véhicule</h4>
                          <p className="text-xs text-muted-foreground">Applique un prix barré avec réduction sur le site et le simulateur</p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-muted-foreground">{newCarForm.has_promo ? "Active" : "Désactivée"}</span>
                        <input
                          type="checkbox"
                          checked={newCarForm.has_promo}
                          onChange={(e) => setNewCarForm({ ...newCarForm, has_promo: e.target.checked })}
                          className="w-5 h-5 accent-primary rounded cursor-pointer"
                        />
                      </div>
                    </div>

                    {newCarForm.has_promo && (
                      <div className="p-4 rounded-xl bg-gradient-to-br from-orange-500/5 via-card to-background border border-orange-500/20 space-y-4 animate-in fade-in duration-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                          <div>
                            <label className="text-xs font-bold uppercase text-muted-foreground mb-1 block">Type de Réduction</label>
                            <div className="grid grid-cols-2 gap-2">
                              <button
                                type="button"
                                onClick={() => setNewCarForm({ ...newCarForm, promo_type: "percentage" })}
                                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border ${
                                  newCarForm.promo_type === "percentage"
                                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                    : "bg-secondary/40 border-border/40 text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                % Pourcentage
                              </button>
                              <button
                                type="button"
                                onClick={() => setNewCarForm({ ...newCarForm, promo_type: "fixed" })}
                                className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border ${
                                  newCarForm.promo_type === "fixed"
                                    ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                    : "bg-secondary/40 border-border/40 text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                € Montant fixe
                              </button>
                            </div>
                          </div>

                          <div>
                            <label className="text-xs font-bold uppercase text-muted-foreground mb-1 block">
                              Valeur de la réduction ({newCarForm.promo_type === "percentage" ? "%" : "€ / jour"})
                            </label>
                            <div className="relative">
                              <Input
                                type="number"
                                min="0"
                                placeholder={newCarForm.promo_type === "percentage" ? "ex: 20" : "ex: 30"}
                                value={newCarForm.promo_value}
                                onChange={(e) => setNewCarForm({ ...newCarForm, promo_value: e.target.value })}
                                className="pr-10 border-orange-500/30 focus:border-orange-500"
                              />
                              <span className="absolute right-3 top-2.5 text-xs font-bold text-orange-400">
                                {newCarForm.promo_type === "percentage" ? "%" : "€"}
                              </span>
                            </div>
                          </div>
                        </div>

                        {/* Aperçu en direct */}
                        {(() => {
                          const rawP = parseFloat(newCarForm.price_per_day) || 0;
                          const val = parseFloat(newCarForm.promo_value) || 0;
                          if (rawP > 0 && val > 0) {
                            const discount = newCarForm.promo_type === "percentage"
                              ? Math.round((rawP * val) / 100)
                              : Math.min(rawP, val);
                            const finalP = Math.max(0, rawP - discount);
                            return (
                              <div className="flex items-center justify-between p-3 rounded-lg bg-orange-500/10 border border-orange-500/20 text-xs">
                                <span className="text-muted-foreground font-medium">Aperçu du tarif promo :</span>
                                <div className="flex items-baseline gap-2">
                                  <span className="line-through text-muted-foreground/70 font-semibold">{rawP}€</span>
                                  <span className="text-lg font-black text-orange-500">{finalP}€ / jour</span>
                                  <span className="px-2 py-0.5 rounded-full bg-orange-500 text-white font-black text-[10px]">
                                    -{newCarForm.promo_type === "percentage" ? `${val}%` : `${val}€`}
                                  </span>
                                </div>
                              </div>
                            );
                          }
                          return null;
                        })()}
                      </div>
                    )}
                  </div>

                  <div className="flex gap-3 pt-4 justify-end border-t">
                    <Button 
                      variant="outline"
                      onClick={() => {
                        setShowAddCar(false);
                        setNewCarImagePreview(null);
                      }}
                    >
                      Annuler
                    </Button>

                    <Button 
                      onClick={async () => {
                        const { brand, model, price_per_day, price_24h, price_48h, price_48h_wk, price_72h_wk, price_mon_fri, weekly_price, monthly_price, tag, image_url, has_promo, promo_type, promo_value } = newCarForm;
                        const price = parseInt(price_per_day);

                        if (brand && model && !isNaN(price)) {
                          try {
                            const response = await fetch(`${API_URL}/cars`, {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                brand,
                                model,
                                tag: tag || 'Disponible maintenant',
                                price_per_day: price,
                                price_24h: price_24h ? parseInt(price_24h) : null,
                                price_48h: price_48h ? parseInt(price_48h) : null,
                                price_48h_wk: price_48h_wk ? parseInt(price_48h_wk) : null,
                                price_72h_wk: price_72h_wk ? parseInt(price_72h_wk) : null,
                                price_mon_fri: price_mon_fri ? parseInt(price_mon_fri) : null,
                                weekly_price: weekly_price ? parseInt(weekly_price) : null,
                                monthly_price: monthly_price ? parseInt(monthly_price) : null,
                                caution_amount: newCarForm.caution_amount ? parseInt(newCarForm.caution_amount) : null,
                                min_license_years: newCarForm.min_license_years ? parseInt(newCarForm.min_license_years) : null,
                                description: newCarForm.description || null,
                                features: newCarFeatures.length > 0 ? newCarFeatures : null,
                                image_url: image_url || '/assets/placeholder.png',
                                specs: ['Automatique', '5 places', 'Essence', 'Climatisation'],
                                is_available: true,
                                has_promo: has_promo,
                                promo_type: promo_type,
                                promo_value: promo_value ? parseFloat(promo_value) : 0,
                              })
                            });

                            if (response.ok) {
                              const result = await response.json();
                              const newCar: Car = {
                                id: (result.carId || result.insertId || Date.now()).toString(),
                                brand,
                                model,
                                price,
                                price_24h: price_24h ? parseInt(price_24h) : undefined,
                                price_48h: price_48h ? parseInt(price_48h) : undefined,
                                price_48h_wk: price_48h_wk ? parseInt(price_48h_wk) : undefined,
                                price_72h_wk: price_72h_wk ? parseInt(price_72h_wk) : undefined,
                                price_mon_fri: price_mon_fri ? parseInt(price_mon_fri) : undefined,
                                weeklyPrice: weekly_price ? parseInt(weekly_price) : price * 7,
                                monthlyPrice: monthly_price ? parseInt(monthly_price) : price * 30,
                                isAvailable: true,
                                imageUrl: image_url || '/assets/placeholder.png',
                                tag: tag || 'Disponible maintenant',
                                has_promo: has_promo,
                                promo_type: promo_type,
                                promo_value: promo_value ? parseFloat(promo_value) : 0,
                              };
                              setCars(prev => [...prev, newCar]);
                              alert('Véhicule ajouté avec succès !');
                              
                              // Reset form
                              setNewCarForm({
                                brand: "",
                                model: "",
                                tag: "Disponible maintenant",
                                price_per_day: "",
                                price_24h: "",
                                price_48h: "",
                                price_48h_wk: "",
                                price_72h_wk: "",
                                price_mon_fri: "",
                                weekly_price: "",
                                monthly_price: "",
                                caution_amount: "",
                                min_license_years: "2",
                                image_url: "",
                                description: "",
                                has_promo: false,
                                promo_type: "percentage",
                                promo_value: "",
                              });
                              setNewCarFeatures([]);
                              setNewCarFeatureInput("");
                              setNewCarImagePreview(null);
                              setShowAddCar(false);
                            } else {
                              alert('Erreur lors de l\'ajout du véhicule sur le serveur');
                            }
                          } catch (error) {
                            console.error('Erreur API:', error);
                            alert('Erreur réseau ou serveur lors de l\'ajout du véhicule');
                          }
                        } else {
                          alert('Veuillez remplir au moins la marque, le modèle et le prix journalier');
                        }
                      }}
                    >
                      Enregistrer le véhicule
                    </Button>
                  </div>
                </CardContent>
              </Card>
            )}

            <div className="bg-card border rounded-xl overflow-hidden shadow-sm">
              <div className="hidden md:grid md:grid-cols-6 gap-4 p-4 bg-secondary/30 text-xs font-bold uppercase tracking-wider text-muted-foreground border-b uppercase">
                <div className="md:col-span-2">Véhicule</div>
                <div className="text-center">État</div>
                <div className="text-center">Prix / Jour</div>
                <div className="md:col-span-2 text-right">Actions</div>
              </div>

              <div className="divide-y">
                {cars.map((car) => (
                  <div key={car.id} className="grid md:grid-cols-6 gap-4 p-4 items-center hover:bg-secondary/10 transition-colors">
                    <div className="md:col-span-2 flex items-center gap-3">
                      <div className="w-16 h-10 rounded-md overflow-hidden bg-secondary/50 flex-shrink-0 flex items-center justify-center">
                        {car.imageUrl ? (
                          <img src={car.imageUrl} alt={car.brand} className="w-full h-full object-cover" />
                        ) : (
                          <Car className="w-6 h-6 text-muted-foreground opacity-30" />
                        )}
                      </div>
                      <div>
                        <h4 className="font-bold text-sm md:text-base">{car.brand} {car.model}</h4>
                        <p className="text-[10px] text-muted-foreground truncate max-w-[150px]">{car.tag}</p>
                      </div>
                    </div>

                    <div className="flex justify-center">
                      <Badge 
                        variant={car.isAvailable ? "default" : "secondary"}
                        className={`${car.isAvailable ? "bg-green-500/10 text-green-500 hover:bg-green-500/20" : "bg-orange-500/10 text-orange-500"} border-none text-[10px] md:text-xs font-bold`}
                      >
                        {car.isAvailable ? "Disponible" : "Indisponible"}
                      </Badge>
                    </div>

                    <div className="text-center">
                      {car.has_promo && car.promo_value ? (
                        <div className="flex flex-col items-center justify-center">
                          <div className="flex items-baseline gap-1.5">
                            <span className="line-through text-xs text-muted-foreground/70 font-semibold">{car.price}€</span>
                            <span className="font-black text-sm md:text-base text-orange-500">
                              {car.promo_type === 'percentage'
                                ? Math.round(car.price * (1 - car.promo_value / 100))
                                : Math.max(0, car.price - car.promo_value)}€
                            </span>
                          </div>
                          <Badge className="bg-orange-500/10 text-orange-400 border border-orange-500/30 text-[10px] py-0 px-2 h-4 mt-0.5 font-bold tracking-tight">
                            🔥 {car.promo_type === 'percentage' ? `-${car.promo_value}%` : `-${car.promo_value}€`}
                          </Badge>
                        </div>
                      ) : (
                        <div className="font-black text-sm md:text-base">
                          {car.price}€
                        </div>
                      )}
                    </div>

                    <div className="md:col-span-2 flex flex-wrap justify-end gap-2">
                       <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs gap-1 hover:bg-primary/10 hover:text-primary font-semibold"
                        title="Modifier la fiche complète du véhicule"
                        onClick={() => openEditCar(car)}
                      >
                        <Edit className="w-4 h-4 text-primary" />
                        <span className="inline">Éditer</span>
                      </Button>

                       <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs gap-1 hover:bg-blue-500/10 hover:text-blue-500"
                        title="Rendre disponible/indisponible"
                        onClick={() => toggleCarAvailability(car.id)}
                      >
                        {car.isAvailable ? <XCircle className="w-4 h-4" /> : <Check className="w-4 h-4" />}
                        <span className="hidden lg:inline">{car.isAvailable ? "Bloquer" : "Activer"}</span>
                      </Button>
                      
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs gap-1 hover:bg-primary/10 hover:text-primary"
                        title="Modifier les tarifs"
                        onClick={() => {
                          setActiveTab("prices");
                          setTimeout(() => {
                            const priceInput = document.getElementById(`price-${car.id}`);
                            if (priceInput) priceInput.scrollIntoView({ behavior: 'smooth', block: 'center' });
                          }, 100);
                        }}
                      >
                        <Euro className="w-4 h-4" />
                        <span className="hidden lg:inline">Tarifs</span>
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs gap-1 hover:bg-secondary"
                        title="Voir le calendrier"
                        onClick={() => {
                          setSelectedCarForCalendar(car);
                          setShowCalendar(true);
                        }}
                      >
                        <Calendar className="w-4 h-4" />
                      </Button>

                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-8 px-2 text-xs text-red-500 hover:bg-red-500/10 hover:text-red-500"
                        title="Supprimer le véhicule"
                        onClick={async () => {
                          if (confirm('Êtes-vous sûr de vouloir supprimer ce véhicule ?')) {
                            try {
                              const response = await fetch(`${API_URL}/cars/${car.id}`, {
                                method: 'DELETE'
                              });

                              if (response.ok) {
                                const updatedCars = cars.filter(c => c.id !== car.id);
                                setCars(updatedCars);
                              } else {
                                alert('Erreur lors de la suppression');
                              }
                            } catch (error) {
                              console.error('Erreur API:', error);
                              alert('Erreur lors de la suppression');
                            }
                          }
                        }}
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

          {/* Tab Clients */}
          <TabsContent value="users" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Gestion des clients</h2>
              <Badge variant="secondary">{users.length} client(s)</Badge>
            </div>

            {/* Barre de recherche */}
            <div className="relative">
              <Input
                placeholder="Rechercher un client par nom, email..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
              <Users className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground w-4 h-4" />
            </div>

            {users.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground">Aucun client pour le moment</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3">
                {users
                  .filter(user => 
                    searchTerm === "" || 
                    user.firstName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    user.lastName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                    user.email.toLowerCase().includes(searchTerm.toLowerCase())
                  )
                  .map((user) => {
                    const userDocs = userDocuments.filter((doc: any) => String(doc.userId) === String(user.id));
                    const isExpanded = expandedUser === user.id;
                    return (
                      <Card key={user.id} className="overflow-hidden">
                        <CardHeader 
                          className="cursor-pointer hover:bg-secondary/50 transition-colors p-4 md:p-6"
                          onClick={() => setExpandedUser(isExpanded ? null : user.id)}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 md:gap-4">
                              <div className="w-10 h-10 md:w-12 md:h-12 rounded-full bg-primary/10 flex items-center justify-center">
                                <Users className="w-5 h-5 md:w-6 md:h-6 text-primary" />
                              </div>
                              <div>
                                <CardTitle className="text-base md:text-lg">{user.firstName} {user.lastName}</CardTitle>
                                <CardDescription className="text-xs md:text-sm">{user.email}</CardDescription>
                              </div>
                            </div>
                            <div className="flex items-center gap-2 md:gap-3">
                              <Badge 
                                variant={user.is_verified ? "default" : "secondary"} 
                                className={`text-xs md:text-sm border-none ${user.is_verified ? "bg-green-500 hover:bg-green-600" : ""}`}
                              >
                                {user.is_verified ? (
                                  <span className="flex items-center gap-1">
                                    <Check className="w-3 h-3" /> Vérifié
                                  </span>
                                ) : (
                                  "Non vérifié"
                                )}
                              </Badge>
                              <Badge variant="outline" className="text-xs md:text-sm">
                                {userDocs.length} doc(s)
                              </Badge>
                              <Button size="sm" variant="ghost" className="p-1 md:p-2">
                                {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                              </Button>
                            </div>
                          </div>
                        </CardHeader>
                        
                        <div id={`user-card-${user.id}`} />
                        
                        {isExpanded && (
                          <CardContent className="border-t pt-4 space-y-6">
                            {/* Informations personnelles */}
                            <div>
                              <h4 className="font-medium mb-3 flex items-center gap-2">
                                <User className="w-4 h-4" />
                                Informations personnelles
                              </h4>
                              <div className="grid md:grid-cols-2 gap-4 text-sm bg-secondary/30 p-4 rounded-lg">
                                <div>
                                  <p className="text-muted-foreground">Email</p>
                                  <p className="font-medium">{user.email}</p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">Téléphone</p>
                                  <p className="font-medium">{user.phone || "Non renseigné"}</p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">Date de création</p>
                                  <p className="font-medium">{new Date(user.createdAt || Date.now()).toLocaleDateString("fr-FR")}</p>
                                </div>
                                <div>
                                  <p className="text-muted-foreground">Statut compte</p>
                                  <Badge variant={user.emailVerified ? "default" : "secondary"}>
                                    {user.emailVerified ? "Vérifié" : "Non vérifié"}
                                  </Badge>
                                </div>
                              </div>
                            </div>

                            {/* Actions administrateur */}
                            <div>
                              <h4 className="font-medium mb-3 flex items-center gap-2">
                                <Settings className="w-4 h-4" />
                                Actions administrateur
                              </h4>
                              <div className="flex flex-wrap gap-2">
                                <Dialog>
                                  <DialogTrigger asChild>
                                    <Button size="sm" variant="outline" className="gap-2">
                                      <FileText className="w-4 h-4" />
                                      Voir les documents ({userDocs.length})
                                    </Button>
                                  </DialogTrigger>
                                  <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                                    <DialogHeader>
                                      <DialogTitle>Documents de {user.firstName} {user.lastName}</DialogTitle>
                                      <DialogDescription>
                                        Vérifiez les documents d'identité et les justificatifs fournis par l'utilisateur.
                                      </DialogDescription>
                                    </DialogHeader>
                                    
                                    {userDocs.length === 0 ? (
                                      <div className="py-12 text-center text-muted-foreground">
                                        Aucun document uploadé par cet utilisateur.
                                      </div>
                                    ) : (
                                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
                                        {userDocs.map((doc: any) => (
                                          <Card key={doc.id} className="overflow-hidden border-2">
                                            <CardHeader className="p-3 bg-secondary/50">
                                              <div className="flex items-center justify-between">
                                                <Badge variant="outline" className="uppercase text-[10px]">
                                                  {doc.type.replace(/_/g, ' ')}
                                                </Badge>
                                                <span className="text-[10px] text-muted-foreground">
                                                  {new Date(doc.uploadedAt).toLocaleDateString()}
                                                </span>
                                              </div>
                                            </CardHeader>
                                            <CardContent className="p-0">
                                              <div 
                                                className="aspect-video bg-black/5 flex items-center justify-center cursor-pointer hover:bg-black/10 transition-colors"
                                                onClick={() => setSelectedImage(doc.fileUrl)}
                                              >
                                                {doc.fileUrl ? (
                                                  <img src={doc.fileUrl} alt={doc.fileName} className="w-full h-full object-contain" />
                                                ) : (
                                                  <div className="text-center p-4">
                                                    <FileText className="w-8 h-8 mx-auto mb-2 text-muted-foreground" />
                                                    <p className="text-xs text-muted-foreground">Aperçu non disponible</p>
                                                  </div>
                                                )}
                                              </div>
                                              <div className="p-3 flex items-center justify-between gap-2 border-t">
                                                <span className="text-xs truncate max-w-[150px] font-medium">{doc.fileName}</span>
                                                <div className="flex gap-1">
                                                  <Button 
                                                    size="sm" 
                                                    variant={doc.status === "verified" ? "default" : "outline"}
                                                    className={`h-7 px-2 text-[10px] ${doc.status === "verified" ? "bg-green-600 hover:bg-green-700" : ""}`}
                                                    onClick={() => updateDocumentStatus(doc.id, "verified")}
                                                  >
                                                    {doc.status === "verified" ? "Vérifié" : "Valider"}
                                                  </Button>
                                                  <Button 
                                                    size="sm" 
                                                    variant="outline"
                                                    className="h-7 px-2 text-[10px] text-red-500 hover:text-red-600"
                                                    onClick={() => {
                                                      const reason = prompt("Raison du refus (obligatoire) :");
                                                      if (reason) {
                                                        updateDocumentStatus(doc.id, "rejected", reason);
                                                      }
                                                    }}
                                                  >
                                                    Refuser
                                                  </Button>
                                                </div>
                                              </div>
                                            </CardContent>
                                          </Card>
                                        ))}
                                      </div>
                                    )}
                                  </DialogContent>
                                </Dialog>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  className={user.is_verified ? "text-red-500 hover:text-red-600 border-red-200" : "text-green-600 hover:text-green-700 border-green-200"}
                                  onClick={async () => {
                                    const action = user.is_verified ? "révoquer" : "valider";
                                    if (confirm(`Souhaitez-vous ${action} manuellement ce compte utilisateur ?`)) {
                                      try {
                                        const response = await fetch(`${API_URL}/users/${user.id}/${user.is_verified ? 'unverify' : 'verify-documents'}`, { method: 'POST' });
                                        if (response.ok) {
                                          setUsers(users.map(u => u.id === user.id ? { ...u, is_verified: !u.is_verified } : u));
                                          alert(`Le compte a été ${user.is_verified ? 'dé-vérifié' : 'vérifié'} avec succès.`);
                                        }
                                      } catch (e) {
                                        console.error(e);
                                      }
                                    }
                                  }}
                                >
                                  {user.is_verified ? "Révoquer vérification" : "Vérifier manuellement"}
                                </Button>

                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={async () => {
                                    if (confirm(`Réinitialiser le mot de passe de ${user.firstName} ${user.lastName} ?`)) {
                                      try {
                                        const response = await fetch(`${API_URL}/users/${user.id}/reset-password`, {
                                          method: 'POST',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ newPassword: 'Choptaloc2026' })
                                        });
                                        if (response.ok) {
                                          alert("Mot de passe réinitialisé avec succès !");
                                        } else {
                                          alert("Erreur lors de la réinitialisation");
                                        }
                                      } catch (error) {
                                        console.error('Erreur API:', error);
                                        alert("Erreur lors de la réinitialisation");
                                      }
                                    }
                                  }}
                                >
                                  <Key className="w-4 h-4" />
                                  Réinitialiser mot de passe
                                </Button>
                                <Button
                                  size="sm"
                                  variant={user.role === "admin" ? "destructive" : "default"}
                                  onClick={async () => {
                                    const newRole = user.role === "admin" ? "user" : "admin";
                                    if (confirm(`Changer le rôle de ${user.firstName} ${user.lastName} de ${user.role} à ${newRole} ?`)) {
                                      try {
                                        const response = await fetch(`${API_URL}/users/${user.id}/role`, {
                                          method: 'PUT',
                                          headers: { 'Content-Type': 'application/json' },
                                          body: JSON.stringify({ role: newRole })
                                        });
                                        if (response.ok) {
                                          const updatedUsers = users.map(u => 
                                            u.id === user.id ? { ...u, role: newRole } : u
                                          );
                                          setUsers(updatedUsers);
                                          alert(`Rôle changé en ${newRole} avec succès !`);
                                        } else {
                                          alert("Erreur lors du changement de rôle");
                                        }
                                      } catch (error) {
                                        console.error('Erreur API:', error);
                                        alert("Erreur lors du changement de rôle");
                                      }
                                    }
                                  }}
                                >
                                  <Shield className="w-4 h-4" />
                                  {user.role === "admin" ? "Rétrograder" : "Promouvoir"}
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={async () => {
                                    if (confirm(`Supprimer le compte de ${user.firstName} ${user.lastName} ? Cette action est irréversible !`)) {
                                      try {
                                        const response = await fetch(`${API_URL}/users/${user.id}`, {
                                          method: 'DELETE'
                                        });
                                        if (response.ok) {
                                          const updatedUsers = users.filter(u => u.id !== user.id);
                                          setUsers(updatedUsers);
                                          alert("Compte supprimé avec succès !");
                                        } else {
                                          alert("Erreur lors de la suppression");
                                        }
                                      } catch (error) {
                                        console.error('Erreur API:', error);
                                        alert("Erreur lors de la suppression");
                                      }
                                    }
                                  }}
                                >
                                  <Trash2 className="w-4 h-4" />
                                  Supprimer
                                </Button>
                              </div>
                            </div>

                            {/* Documents */}
                            <div>
                              <h4 className="font-medium mb-3 flex items-center gap-2">
                                <FileText className="w-4 h-4" />
                                Documents ({userDocs.length}/5)
                              </h4>
                              {userDocs.length === 0 ? (
                                <p className="text-sm text-muted-foreground bg-secondary/30 p-4 rounded-lg">
                                  Aucun document uploadé
                                </p>
                              ) : (
                                <div className="space-y-4">
                                  {userDocs.map((doc: any) => (
                                    <div key={doc.id} className="border p-4 rounded-lg space-y-3">
                                      <div className="flex items-center justify-between">
                                        <div>
                                          <p className="font-medium">{doc.fileName}</p>
                                          <p className="text-muted-foreground text-xs">
                                            {documentLabels[doc.type] || doc.type} - {new Date(doc.uploadedAt).toLocaleDateString("fr-FR")}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2">
                                          <Badge variant={
                                            doc.status === "verified" ? "default" : 
                                            doc.status === "rejected" ? "destructive" : "secondary"
                                          }>
                                            {doc.status === "verified" ? "Vérifié" : 
                                             doc.status === "rejected" ? "Refusé" : "En attente"}
                                          </Badge>
                                        </div>
                                      </div>

                                      {/* Affichage de l'image */}
                                      {doc.fileUrl && (
                                        <div 
                                          className="border rounded-lg p-2 cursor-pointer hover:border-primary transition-colors"
                                          onClick={() => setSelectedImage(doc.fileUrl)}
                                        >
                                          <img
                                            src={doc.fileUrl}
                                            alt={doc.fileName}
                                            className="max-w-full h-auto max-h-48 object-contain"
                                          />
                                          <p className="text-xs text-center text-muted-foreground mt-2">Cliquez pour agrandir</p>
                                        </div>
                                      )}

                                      {/* Raison du refus */}
                                      {doc.status === "rejected" && doc.rejectionReason && (
                                        <div className="text-sm text-destructive bg-destructive/10 p-2 rounded">
                                          <strong>Raison du refus :</strong> {doc.rejectionReason}
                                        </div>
                                      )}

                                      {/* Actions */}
                                      <div className="flex items-center gap-2 flex-wrap">
                                        {doc.status !== "verified" && (
                                          <Button
                                            size="sm"
                                            onClick={async () => {
                                              try {
                                                const response = await fetch(`${API_URL}/documents/${doc.id}/status`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'verified' })
                                                });
                                                
                                                if (response.ok) {
                                                  const updatedDocs = userDocuments.map((d: any) =>
                                                    d.id === doc.id ? { ...d, status: "verified", isVerified: true, rejectionReason: undefined } : d
                                                  );
                                                  setUserDocuments(updatedDocs);
                                                  alert("Document vérifié avec succès !");
                                                } else {
                                                  alert("Erreur lors de la vérification");
                                                }
                                              } catch (error) {
                                                console.error('Erreur API:', error);
                                                alert("Erreur lors de la vérification");
                                              }
                                            }}
                                          >
                                            Vérifier
                                          </Button>
                                        )}
                                        {doc.status === "verified" && (
                                          <Button
                                            size="sm"
                                            variant="secondary"
                                            onClick={() => {
                                              const updatedDocs = userDocuments.map((d: any) =>
                                                d.id === doc.id ? { ...d, status: "pending", isVerified: false } : d
                                              );
                                              setUserDocuments(updatedDocs);
                                              alert("Vérification annulée");
                                            }}
                                          >
                                            Annuler
                                          </Button>
                                        )}
                                        <Button
                                          size="sm"
                                          variant="destructive"
                                          onClick={async () => {
                                            const reason = prompt("Raison du refus :");
                                            if (reason) {
                                              try {
                                                const response = await fetch(`${API_URL}/documents/${doc.id}/status`, {
                                                  method: 'PUT',
                                                  headers: { 'Content-Type': 'application/json' },
                                                  body: JSON.stringify({ status: 'rejected', rejectionReason: reason })
                                                });
                                                
                                                if (response.ok) {
                                                  const updatedDocs = userDocuments.map((d: any) =>
                                                    d.id === doc.id ? { ...d, status: "rejected", isVerified: false, rejectionReason: reason } : d
                                                  );
                                                  setUserDocuments(updatedDocs);
                                                  alert("Document refusé");
                                                } else {
                                                  alert("Erreur lors du refus");
                                                }
                                              } catch (error) {
                                                console.error('Erreur API:', error);
                                                alert("Erreur lors du refus");
                                              }
                                            }
                                          }}
                                        >
                                          Refuser
                                        </Button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            {/* Actions globales */}
                            <div className="flex gap-2 pt-4 border-t">
                              {!user.emailVerified && (
                                <Button
                                  size="sm"
                                  onClick={async () => {
                                    try {
                                      const response = await fetch(`${API_URL}/users/${user.id}`, {
                                        method: 'PUT',
                                        headers: { 'Content-Type': 'application/json' },
                                        body: JSON.stringify({ emailVerified: true })
                                      });
                                      
                                      if (response.ok) {
                                        const updatedUsers = users.map((u: any) =>
                                          u.id === user.id ? { ...u, emailVerified: true } : u
                                        );
                                        setUsers(updatedUsers);
                                        alert("Compte vérifié avec succès !");
                                      } else {
                                        alert("Erreur lors de la vérification");
                                      }
                                    } catch (error) {
                                      console.error('Erreur API:', error);
                                      alert("Erreur lors de la vérification");
                                    }
                                  }}
                                >
                                  Vérifier le compte
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="destructive"
                                onClick={async () => {
                                  if (confirm(`Êtes-vous sûr de vouloir supprimer le compte de ${user.firstName} ${user.lastName} ?`)) {
                                    try {
                                      const response = await fetch(`${API_URL}/users/${user.id}`, {
                                        method: 'DELETE'
                                      });
                                      
                                      if (response.ok) {
                                        const updatedUsers = users.filter(u => u.id !== user.id);
                                        setUsers(updatedUsers);
                                        
                                        const updatedDocs = userDocuments.filter((doc: any) => String(doc.userId) !== String(user.id));
                                        setUserDocuments(updatedDocs);
                                      } else {
                                        alert("Erreur lors de la suppression");
                                      }
                                    } catch (error) {
                                      console.error('Erreur API:', error);
                                      alert("Erreur lors de la suppression");
                                    }
                                  }
                                }}
                              >
                                Supprimer le compte
                              </Button>
                            </div>
                          </CardContent>
                        )}
                      </Card>
                    );
                  })}
              </div>
            )}
          </TabsContent>

          {/* Tab Prix */}
          <TabsContent value="prices" className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">Gestion des tarifs</h2>
                <p className="text-sm text-muted-foreground">Ajustez les prix journaliers, hebdomadaires et mensuels</p>
              </div>
              <Badge variant="secondary" className="font-bold">{cars.length} véhicule(s)</Badge>
            </div>

            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {cars.map((car) => (
                <Card key={car.id} className="border-2 hover:border-primary/50 transition-all shadow-sm">
                  <CardHeader className="pb-3 border-b bg-secondary/10">
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base font-bold">{car.brand} {car.model}</CardTitle>
                    </div>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix journalier (€ / jour)</label>
                        <Input type="number" defaultValue={car.price} min="0" id={`price-${car.id}`} placeholder="Prix journalier" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix 24H (€)</label>
                        <Input type="number" defaultValue={car.price_24h} min="0" id={`price-24h-${car.id}`} placeholder="ex: 60" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix 48H classique (€)</label>
                        <Input type="number" defaultValue={car.price_48h} min="0" id={`price-48h-${car.id}`} placeholder="ex: 110" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix 48H spécial WK (€)</label>
                        <Input type="number" defaultValue={car.price_48h_wk} min="0" id={`price-48h-wk-${car.id}`} placeholder="ex: 130" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix 72H spécial WK (€)</label>
                        <Input type="number" defaultValue={car.price_72h_wk} min="0" id={`price-72h-wk-${car.id}`} placeholder="ex: 180" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix Lun. au Ven. (5j) (€)</label>
                        <Input type="number" defaultValue={car.price_mon_fri} min="0" id={`price-mon-fri-${car.id}`} placeholder="ex: 220" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix hebdomadaire (€ / semaine)</label>
                        <Input type="number" defaultValue={car.weeklyPrice || car.price * 7} min="0" id={`weekly-price-${car.id}`} placeholder="Prix hebdomadaire" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Prix mensuel (€ / mois)</label>
                        <Input type="number" defaultValue={car.monthlyPrice || car.price * 30} min="0" id={`monthly-price-${car.id}`} placeholder="Prix mensuel" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Caution (€)</label>
                        <Input type="number" defaultValue={car.caution_amount} min="0" id={`caution-${car.id}`} placeholder="Caution par défaut" />
                      </div>
                      <div>
                        <label className="text-sm font-medium mb-1 block">Années de permis (ans)</label>
                        <Input type="number" defaultValue={car.min_license_years} min="0" id={`license-${car.id}`} placeholder="Années par défaut" />
                      </div>
                      <Button
                        size="sm"
                        className="w-full"
                        onClick={async () => {
                          const dailyInput = document.getElementById(`price-${car.id}`) as HTMLInputElement;
                          const p24hInput = document.getElementById(`price-24h-${car.id}`) as HTMLInputElement;
                          const p48hInput = document.getElementById(`price-48h-${car.id}`) as HTMLInputElement;
                          const p48hWkInput = document.getElementById(`price-48h-wk-${car.id}`) as HTMLInputElement;
                          const p72hWkInput = document.getElementById(`price-72h-wk-${car.id}`) as HTMLInputElement;
                          const pMonFriInput = document.getElementById(`price-mon-fri-${car.id}`) as HTMLInputElement;
                          const weeklyInput = document.getElementById(`weekly-price-${car.id}`) as HTMLInputElement;
                          const monthlyInput = document.getElementById(`monthly-price-${car.id}`) as HTMLInputElement;
                          const cautionInput = document.getElementById(`caution-${car.id}`) as HTMLInputElement;
                          const licenseInput = document.getElementById(`license-${car.id}`) as HTMLInputElement;
                          
                          const newDailyPrice = parseInt(dailyInput.value);
                          const new24h = parseInt(p24hInput.value);
                          const new48h = parseInt(p48hInput.value);
                          const new48hWk = parseInt(p48hWkInput.value);
                          const new72hWk = parseInt(p72hWkInput.value);
                          const newMonFri = parseInt(pMonFriInput.value);
                          const newWeeklyPrice = parseInt(weeklyInput.value);
                          const newMonthlyPrice = parseInt(monthlyInput.value);
                          const parsedCaution = parseInt(cautionInput.value);
                          const newCaution = isNaN(parsedCaution) ? null : parsedCaution;
                          const parsedLicense = parseInt(licenseInput.value);
                          const newLicense = isNaN(parsedLicense) ? null : parsedLicense;
                          
                          if (newDailyPrice && newDailyPrice > 0) {
                            try {
                              const response = await fetch(`${API_URL}/cars/${car.id}`, {
                                method: 'PUT',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  price_per_day: newDailyPrice,
                                  price_24h: isNaN(new24h) ? null : new24h,
                                  price_48h: isNaN(new48h) ? null : new48h,
                                  price_48h_wk: isNaN(new48hWk) ? null : new48hWk,
                                  price_72h_wk: isNaN(new72hWk) ? null : new72hWk,
                                  price_mon_fri: isNaN(newMonFri) ? null : newMonFri,
                                  weekly_price: isNaN(newWeeklyPrice) ? null : newWeeklyPrice,
                                  monthly_price: isNaN(newMonthlyPrice) ? null : newMonthlyPrice,
                                  caution_amount: newCaution,
                                  min_license_years: newLicense
                                })
                              });
                              
                              if (response.ok) {
                                const updatedCars = cars.map(c =>
                                  c.id === car.id 
                                    ? { 
                                        ...c, 
                                        price: newDailyPrice,
                                        price_24h: isNaN(new24h) ? undefined : new24h,
                                        price_48h: isNaN(new48h) ? undefined : new48h,
                                        price_48h_wk: isNaN(new48hWk) ? undefined : new48hWk,
                                        price_72h_wk: isNaN(new72hWk) ? undefined : new72hWk,
                                        price_mon_fri: isNaN(newMonFri) ? undefined : newMonFri,
                                        weeklyPrice: isNaN(newWeeklyPrice) ? newDailyPrice * 7 : newWeeklyPrice,
                                        monthlyPrice: isNaN(newMonthlyPrice) ? newDailyPrice * 30 : newMonthlyPrice
                                      } 
                                    : c
                                );
                                setCars(updatedCars);
                                alert('Tarifs mis à jour avec succès !');
                              } else {
                                alert('Erreur lors de la mise à jour des tarifs');
                              }
                            } catch (error) {
                              console.error('Erreur API:', error);
                              alert('Erreur lors de la mise à jour des tarifs');
                            }
                          } else {
                            alert('Veuillez entrer un prix journalier valide');
                          }
                        }}
                      >
                        Enregistrer les tarifs
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          </TabsContent>

          {/* Tab Calendrier Global */}
          <TabsContent value="global-calendar" className="space-y-4">
            <h2 className="text-xl font-semibold">Calendrier Global - Tous les véhicules</h2>
            {/* Scroll horizontal sur mobile pour le Gantt */}
            <div className="overflow-x-auto">
              <div style={{ minWidth: 720 }}>
                <GlobalCalendar cars={cars} bookings={bookings} />
              </div>
            </div>
          </TabsContent>

          {/* Tab Messagerie */}
          <TabsContent value="messages" className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-semibold">Messagerie</h2>
              <Badge variant="secondary">{contactMessages.length} message(s)</Badge>
            </div>

            {contactMessages.length === 0 ? (
              <Card>
                <CardContent className="py-12 text-center">
                  <p className="text-muted-foreground">Aucun message pour le moment</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-4">
                {contactMessages.map((message) => (
                  <Card key={message.id} className={`${!message.is_read ? 'border-orange-500 bg-orange-50/5' : ''}`}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                          <div className="w-10 h-10 rounded-full bg-primary/10 flex items-center justify-center">
                            <User className="w-5 h-5 text-primary" />
                          </div>
                          <div>
                            <CardTitle className="text-base">{message.name}</CardTitle>
                            <CardDescription className="text-xs">{message.email}</CardDescription>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          {!message.is_read && (
                            <Badge variant="default" className="text-xs">Non lu</Badge>
                          )}
                          <Badge variant="outline" className="text-xs">
                            {new Date(message.created_at).toLocaleDateString("fr-FR")}
                          </Badge>
                          <div className="flex gap-2">
                            {!message.is_read && (
                              <Button 
                                size="sm" 
                                variant="outline" 
                                className="h-8"
                                onClick={() => markMessageAsRead(message.id)}
                              >
                                <Check className="w-3 h-3 mr-1" /> Marquer lu
                              </Button>
                            )}
                            <Button 
                              size="sm" 
                              variant="ghost" 
                              className="h-8 text-red-500 hover:text-red-600 hover:bg-red-50"
                              onClick={() => deleteMessage(message.id)}
                            >
                              <Trash2 className="w-3 h-3" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="space-y-3">
                        {message.phone && (
                          <div className="flex items-center gap-2 text-sm">
                            <span className="text-muted-foreground">Téléphone:</span>
                            <span>{message.phone}</span>
                          </div>
                        )}
                        {message.subject && (
                          <div className="flex items-center gap-2 text-sm">
                            <span className="text-muted-foreground">Sujet:</span>
                            <span className="font-medium">{message.subject}</span>
                          </div>
                        )}
                        <div>
                          <p className="text-muted-foreground text-sm mb-1">Message:</p>
                          <p className="text-sm bg-secondary/30 p-3 rounded-lg">{message.message}</p>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="settings" className="space-y-6">
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="text-2xl font-black tracking-tight">Réglages Système</h2>
                <p className="text-muted-foreground text-sm">Configurez l'ensemble de votre agence de location</p>
              </div>
              <Button 
                variant="outline" 
                className="gap-2 border-primary/20 hover:bg-primary/5"
                onClick={() => saveGlobalSettings(companySettings)}
              >
                <Save className="w-4 h-4" /> Sauvegarder tout
              </Button>
            </div>
            
            <div className="flex flex-col md:flex-row gap-8 mt-8">
              {/* Sidebar des réglages */}
              <div className="w-full md:w-64 space-y-2">
                {[
                  { id: "company", label: "Entreprise", icon: Building2 },
                  { id: "rental", label: "Location & Tarifs", icon: Key },
                  { id: "promo_codes", label: "Codes Promo", icon: TrendingUp },
                  { id: "availability", label: "Disponibilité & Pause", icon: Calendar },
                  { id: "system", label: "Système & Accès", icon: Settings2 },
                ].map((item) => (
                  <button
                    key={item.id}
                    onClick={() => setSettingsActiveCategory(item.id)}
                    className={`w-full flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                      settingsActiveCategory === item.id 
                        ? "bg-primary text-primary-foreground shadow-lg shadow-primary/20" 
                        : "hover:bg-secondary text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <item.icon className={`w-4 h-4 ${settingsActiveCategory === item.id ? "" : "text-muted-foreground"}`} />
                    {item.label}
                  </button>
                ))}
              </div>

              {/* Contenu des réglages */}
              <div className="flex-1 max-w-3xl">
                {settingsActiveCategory === "company" && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <Card className="border-none shadow-none bg-transparent">
                      <CardHeader className="px-0 pt-0">
                        <CardTitle className="text-xl">Coordonnées de la société</CardTitle>
                        <CardDescription>Informations affichées sur le site et les factures</CardDescription>
                      </CardHeader>
                      <CardContent className="px-0 space-y-4">
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Nom commercial</label>
                            <Input 
                              value={companySettings.company_name} 
                              onChange={(e) => setCompanySettings({...companySettings, company_name: e.target.value})}
                              className="bg-background"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Numéro SIRET</label>
                            <Input 
                              value={companySettings.company_siret} 
                              onChange={(e) => setCompanySettings({...companySettings, company_siret: e.target.value})}
                              className="bg-background"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-bold uppercase text-muted-foreground">Adresse du siège</label>
                          <Input 
                            value={companySettings.company_address} 
                            onChange={(e) => setCompanySettings({...companySettings, company_address: e.target.value})}
                            className="bg-background"
                          />
                        </div>
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Email de contact</label>
                            <Input 
                              value={companySettings.company_email} 
                              onChange={(e) => setCompanySettings({...companySettings, company_email: e.target.value})}
                              className="bg-background"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Téléphone</label>
                            <Input 
                              value={companySettings.company_phone} 
                              onChange={(e) => setCompanySettings({...companySettings, company_phone: e.target.value})}
                              className="bg-background"
                            />
                          </div>
                        </div>
                        <div className="space-y-2">
                          <label className="text-xs font-bold uppercase text-muted-foreground">Email de notification propriétaire (nouvelles réservations)</label>
                          <Input 
                            type="email"
                            value={companySettings.owner_notification_email || ""} 
                            onChange={(e) => setCompanySettings({...companySettings, owner_notification_email: e.target.value})}
                            placeholder="choptalocservice@gmail.com"
                            className="bg-background"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            Reçoit un email automatique dès qu'une nouvelle demande de réservation est émise sur le site (par défaut : choptalocservice@gmail.com).
                          </p>
                        </div>
                        
                        <h3 className="font-bold text-sm pt-4 border-b pb-2">Horaires Standard (Footer)</h3>
                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Semaine</label>
                            <Input 
                              value={companySettings.opening_hours_week} 
                              onChange={(e) => setCompanySettings({...companySettings, opening_hours_week: e.target.value})}
                              placeholder="ex: 09:00 - 18:00"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Week-end</label>
                            <Input 
                              value={companySettings.opening_hours_weekend} 
                              onChange={(e) => setCompanySettings({...companySettings, opening_hours_weekend: e.target.value})}
                              placeholder="ex: Fermé"
                            />
                          </div>
                        </div>
                        
                        <h3 className="font-bold text-sm pt-6 border-b pb-2">Page d'Accueil</h3>
                        <div className="space-y-4 pt-4">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Titre - Ligne 1</label>
                            <Input 
                              value={companySettings.hero_title_line1} 
                              onChange={(e) => setCompanySettings({...companySettings, hero_title_line1: e.target.value})}
                              placeholder="Louez l'Excellence,"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Titre - Ligne 2 (orange)</label>
                            <Input 
                              value={companySettings.hero_title_line2} 
                              onChange={(e) => setCompanySettings({...companySettings, hero_title_line2: e.target.value})}
                              placeholder="Pilotez l'Émotion"
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Sous-titre</label>
                            <textarea 
                              className="w-full min-h-[60px] p-3 text-sm rounded-xl border bg-secondary/30 focus:outline-none focus:ring-2 focus:ring-primary/50"
                              value={companySettings.hero_subtitle}
                              onChange={(e) => setCompanySettings({...companySettings, hero_subtitle: e.target.value})}
                              placeholder="Des véhicules premium à votre portée..."
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {settingsActiveCategory === "rental" && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <Card className="border-none shadow-none bg-transparent">
                      <CardHeader className="px-0 pt-0">
                        <CardTitle className="text-xl">Politique de Location</CardTitle>
                        <CardDescription>Règles appliquées lors des réservations</CardDescription>
                      </CardHeader>
                      <CardContent className="px-0 space-y-6">
                        <div className="grid md:grid-cols-3 gap-6">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Âge minimum</label>
                            <Input 
                              type="number"
                              value={companySettings.rental_min_age} 
                              onChange={(e) => setCompanySettings({...companySettings, rental_min_age: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Ancienneté permis</label>
                            <Input 
                              type="number"
                              value={companySettings.rental_min_license_years} 
                              onChange={(e) => setCompanySettings({...companySettings, rental_min_license_years: e.target.value})}
                            />
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Caution (€)</label>
                            <Input 
                              type="number"
                              value={companySettings.rental_default_deposit} 
                              onChange={(e) => setCompanySettings({...companySettings, rental_default_deposit: e.target.value})}
                            />
                          </div>
                        </div>
                        
                        <div className="space-y-2">
                          <label className="text-xs font-bold uppercase text-muted-foreground">Réduction Globale (%)</label>
                          <div className="relative">
                            <Input 
                              type="number"
                              value={companySettings.global_discount} 
                              onChange={(e) => setCompanySettings({...companySettings, global_discount: e.target.value})}
                            />
                            <span className="absolute right-3 top-2 text-muted-foreground">%</span>
                          </div>
                          <p className="text-[10px] text-muted-foreground italic">S'applique sur l'ensemble de la flotte</p>
                        </div>

                        <div className="grid md:grid-cols-2 gap-4 mt-6 pt-6 border-t border-border">
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Type d'acompte</label>
                            <select 
                              value={companySettings.booking_acompte_type || "percentage"}
                              onChange={(e) => setCompanySettings({...companySettings, booking_acompte_type: e.target.value})}
                              className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              <option value="percentage">Pourcentage (%)</option>
                              <option value="fixed">Montant fixe (€)</option>
                            </select>
                          </div>
                          <div className="space-y-2">
                            <label className="text-xs font-bold uppercase text-muted-foreground">Valeur de l'acompte</label>
                            <Input 
                              type="number"
                              value={companySettings.booking_acompte_value || "50"} 
                              onChange={(e) => setCompanySettings({...companySettings, booking_acompte_value: e.target.value})}
                            />
                          </div>
                        </div>

                        <div className="space-y-4 mt-6 pt-6 border-t border-border">
                          <h4 className="font-bold text-sm">Liens de Paiement</h4>
                          <p className="text-xs text-muted-foreground">Liens de paiement pour les réservations (fonctionnalité à venir)</p>
                          <div className="space-y-3">
                            <div className="space-y-2">
                              <label className="text-xs font-bold uppercase text-muted-foreground">Lien paiement acompte</label>
                              <Input 
                                value={companySettings.payment_link_acompte || ""} 
                                onChange={(e) => setCompanySettings({...companySettings, payment_link_acompte: e.target.value})}
                                placeholder="https://..."
                              />
                            </div>
                            <div className="space-y-2">
                              <label className="text-xs font-bold uppercase text-muted-foreground">Lien paiement réservation totale</label>
                              <Input 
                                value={companySettings.payment_link_full || ""} 
                                onChange={(e) => setCompanySettings({...companySettings, payment_link_full: e.target.value})}
                                placeholder="https://..."
                              />
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}

                {settingsActiveCategory === "promo_codes" && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <div className="flex items-center justify-between">
                      <div>
                        <CardTitle className="text-xl">Codes Promotionnels</CardTitle>
                        <CardDescription>Créez et gérez vos codes promo</CardDescription>
                      </div>
                      <Button 
                        onClick={() => {
                          setEditingPromoCode(null);
                          setPromoForm({
                            code: "",
                            discount_type: "percentage",
                            discount_value: "",
                            max_uses: "",
                            valid_from: "",
                            valid_until: "",
                            min_booking_amount: "0",
                            is_active: true,
                            car_id: "",
                            description: ""
                          });
                          setShowPromoDialog(true);
                        }}
                        className="gap-2"
                      >
                        <TrendingUp className="w-4 h-4" /> Nouveau code
                      </Button>
                    </div>

                    {promoCodesError && <p role="alert" className="rounded-lg border border-orange-500/30 bg-orange-500/10 p-3 text-sm text-orange-400">{promoCodesError}</p>}

                    <div className="space-y-3">
                      {promoCodes.length === 0 && !promoCodesError ? (
                        <div className="text-center py-12 text-muted-foreground">
                          Aucun code promo créé
                        </div>
                      ) : (
                        promoCodes.map((promo) => (
                          <div key={promo.id} className="p-4 rounded-xl bg-secondary/30 border border-border/50 flex items-center justify-between">
                            <div className="flex-1">
                              <div className="flex items-center gap-3">
                                <span className="font-bold text-lg">{promo.code}</span>
                                <Badge variant={promo.is_active ? "default" : "secondary"}>
                                  {promo.is_active ? "Actif" : "Inactif"}
                                </Badge>
                              </div>
                              <div className="text-sm text-muted-foreground mt-1">
                                {promo.discount_type === 'percentage' ? `${promo.discount_value}%` : `${promo.discount_value}€`}
                                {` • ${promo.car_id ? `${promo.car_brand || ''} ${promo.car_model || `Véhicule #${promo.car_id}`}`.trim() : 'Toute la flotte'}`}
                                {promo.max_uses && ` • ${promo.current_uses}/${promo.max_uses} utilisations`}
                                {promo.valid_until && ` • Expire: ${new Date(promo.valid_until).toLocaleDateString('fr-FR')}`}
                              </div>
                              {promo.description && (
                                <p className="text-xs text-muted-foreground mt-1">{promo.description}</p>
                              )}
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => openEditPromo(promo)}
                              >
                                <Edit className="w-4 h-4" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => deletePromoCode(promo.id)}
                              >
                                <Trash2 className="w-4 h-4 text-red-500" />
                              </Button>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}

                {settingsActiveCategory === "availability" && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <Card className="border-none shadow-none bg-transparent">
                      <CardHeader className="px-0 pt-0">
                        <CardTitle className="text-xl">Disponibilité du service</CardTitle>
                        <CardDescription>Gérez les périodes d'ouverture et de fermeture</CardDescription>
                      </CardHeader>
                      <CardContent className="px-0 space-y-6">
                        <div className="flex items-center justify-between p-4 rounded-2xl bg-yellow-500/10 border border-yellow-500/20">
                          <div className="space-y-0.5">
                            <h4 className="font-bold text-sm text-yellow-600">Mode Vacances / Pause</h4>
                            <p className="text-xs text-muted-foreground">Désactive les réservations pour tout le site</p>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={companySettings.vacation_mode === 'true'}
                              onChange={(e) => setCompanySettings({...companySettings, vacation_mode: String(e.target.checked)})}
                              className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-yellow-500/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-yellow-500"></div>
                          </label>
                        </div>

                        {companySettings.vacation_mode === 'true' && (
                          <div className="grid grid-cols-2 gap-4 p-4 border rounded-2xl bg-secondary/20 animate-in zoom-in-95">
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground">Date de début</label>
                              <Input 
                                type="date"
                                value={companySettings.vacation_start} 
                                onChange={(e) => setCompanySettings({...companySettings, vacation_start: e.target.value})}
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="text-[10px] font-bold uppercase text-muted-foreground">Date de fin</label>
                              <Input 
                                type="date"
                                value={companySettings.vacation_end} 
                                onChange={(e) => setCompanySettings({...companySettings, vacation_end: e.target.value})}
                              />
                            </div>
                            <p className="col-span-2 text-[10px] text-muted-foreground italic text-center">
                              Pendant cette période, les clients verront un message d'absence et les réservations seront bloquées.
                            </p>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  </div>
                )}

                {settingsActiveCategory === "system" && (
                  <div className="space-y-6 animate-in fade-in slide-in-from-right-4 duration-300">
                    <Card className="border-none shadow-none bg-transparent">
                      <CardHeader className="px-0 pt-0">
                        <CardTitle className="text-xl">Maintenance & Alertes</CardTitle>
                        <CardDescription>Contrôle technique de l'application</CardDescription>
                      </CardHeader>
                      <CardContent className="px-0 space-y-6">
                        <div className="flex items-center justify-between p-4 rounded-2xl bg-red-500/10 border border-red-500/20">
                          <div className="space-y-0.5">
                            <h4 className="font-bold text-sm text-red-600">Mode Maintenance</h4>
                            <p className="text-xs text-muted-foreground">Bloque tout accès client immédiat</p>
                          </div>
                          <label className="relative inline-flex items-center cursor-pointer">
                            <input
                              type="checkbox"
                              checked={companySettings.maintenance_mode === 'true'}
                              onChange={(e) => setCompanySettings({...companySettings, maintenance_mode: String(e.target.checked)})}
                              className="sr-only peer"
                            />
                            <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-red-500/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-red-500"></div>
                          </label>
                        </div>

                        <div className="space-y-2 pt-4">
                          <label className="text-xs font-bold uppercase text-muted-foreground">Message d'alerte global (Bandeau haut)</label>
                          <textarea 
                            className="w-full min-h-[80px] p-3 text-sm rounded-xl border bg-secondary/30 focus:outline-none focus:ring-2 focus:ring-primary/50"
                            value={companySettings.alert_message}
                            onChange={(e) => setCompanySettings({...companySettings, alert_message: e.target.value})}
                            placeholder="Ex: -10% sur toutes les locations cette semaine !"
                          />
                        </div>
                      </CardContent>
                    </Card>
                  </div>
                )}
                
                <div className="mt-12 pt-6 border-t flex justify-end">
                   <Button 
                    className="gap-2 px-8 py-6 rounded-2xl text-base font-bold shadow-xl shadow-primary/20"
                    onClick={() => saveGlobalSettings(companySettings)}
                  >
                    <Save className="w-5 h-5" /> Enregistrer les modifications
                  </Button>
                </div>
              </div>
            </div>
          </TabsContent>

          {/* Tab Statistiques */}
          <TabsContent value="stats" className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 mb-2">
              <div className="flex items-center gap-3">
                <div style={{background:'linear-gradient(135deg,#d4a843,#b8922e)', borderRadius:12, padding:'8px 10px', display:'flex', alignItems:'center', justifyContent:'center'}}>
                  <BarChart2 className="w-5 h-5 text-black" />
                </div>
                <div>
                  <h2 style={{fontSize:22, fontWeight:700, color:'#f1f0ee', margin:0}}>Statistiques & Revenus</h2>
                  <p style={{fontSize:13, color:'#a09d95', margin:0}}>Vue d'ensemble de votre activité</p>
                </div>
              </div>

              {/* Option d'exclusion des réservations du propriétaire */}
              <div
                style={{
                  background: excludeOwnerStats
                    ? 'linear-gradient(135deg, rgba(212,168,67,0.14), rgba(28,25,20,0.98))'
                    : 'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))',
                  border: excludeOwnerStats
                    ? '1px solid rgba(212,168,67,0.45)'
                    : '1px solid rgba(255,255,255,0.1)',
                  borderRadius: 14,
                  padding: '12px 16px',
                  transition: 'all 0.2s ease',
                }}
                className="flex items-center justify-between gap-4"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span style={{fontSize:13, fontWeight:700, color:'#f1f0ee'}}>
                      Exclure les réservations du propriétaire
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: 999,
                        background: excludeOwnerStats ? 'rgba(212,168,67,0.2)' : 'rgba(255,255,255,0.06)',
                        color: excludeOwnerStats ? '#d4a843' : '#a09d95',
                        border: excludeOwnerStats ? '1px solid rgba(212,168,67,0.35)' : '1px solid rgba(255,255,255,0.08)',
                      }}
                    >
                      {excludeOwnerStats ? 'Exclues du CA' : 'Incluses'}
                    </span>
                  </div>
                  <p style={{fontSize:12, color:'#a09d95', margin:0}}>
                    {ownerStatsInfo.ownerName} ({ownerStatsInfo.ownerEmail})
                    {ownerStatsInfo.totalBookings > 0 && (
                      <span style={{color: excludeOwnerStats ? '#d4a843' : '#8b8fa3'}}>
                        {' '}• {ownerStatsInfo.totalBookings} résa ({ownerStatsInfo.revenue.toLocaleString('fr-FR', { maximumFractionDigits: 0 })}€)
                      </span>
                    )}
                  </p>
                </div>

                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    aria-label="Exclure les réservations du propriétaire des statistiques"
                    checked={excludeOwnerStats}
                    onChange={(e) => handleToggleExcludeOwnerStats(e.target.checked)}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-700 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-amber-500/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-amber-500"></div>
                </label>
              </div>
            </div>

            {statsLoading && (
              <p style={{color:'#a09d95', fontSize:14}}>Chargement des statistiques…</p>
            )}
            {statsError && (
              <div style={{display:'flex', alignItems:'center', gap:12}}>
                <p style={{color:'#ef4444', fontSize:14, margin:0}}>{statsError}</p>
                <Button variant="outline" size="sm" onClick={() => fetchMonthlyStats(excludeOwnerStats)}>Réessayer</Button>
              </div>
            )}

            {/* KPIs principaux */}
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Total réservations */}
              <Card style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:'1px solid rgba(212,168,67,0.2)', borderRadius:16}}>
                <CardHeader className="pb-3">
                  <CardDescription style={{color:'#a09d95', fontSize:12, textTransform:'uppercase', letterSpacing:'0.1em'}}>Total réservations</CardDescription>
                  <CardTitle style={{fontSize:36, fontWeight:800, color:'#f1f0ee'}}>{statsTotals.totalBookings}</CardTitle>
                  <p style={{fontSize:12, color:'#d4a843', marginTop:4, display:'flex', alignItems:'center', gap:4}}>
                    <TrendingUp className="w-3 h-3 inline" /> Toutes périodes ({statsTotals.confirmedCount} confirmées)
                  </p>
                </CardHeader>
              </Card>

              {/* CA total confirmé + terminé */}
              <Card style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:'1px solid rgba(34,197,94,0.25)', borderRadius:16}}>
                <CardHeader className="pb-3">
                  <CardDescription style={{color:'#a09d95', fontSize:12, textTransform:'uppercase', letterSpacing:'0.1em'}}>Chiffre d'affaires total</CardDescription>
                  <CardTitle style={{fontSize:36, fontWeight:800, color:'#22c55e'}}>
                    {statsTotals.revenue.toLocaleString('fr-FR', { maximumFractionDigits: 0 })}€
                  </CardTitle>
                  <p style={{fontSize:12, color:'#22c55e', marginTop:4}}>Confirmées + Terminées</p>
                </CardHeader>
              </Card>

              {/* CA du mois courant */}
              <Card style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:'1px solid rgba(212,168,67,0.3)', borderRadius:16}}>
                <CardHeader className="pb-3">
                  <CardDescription style={{color:'#a09d95', fontSize:12, textTransform:'uppercase', letterSpacing:'0.1em'}}>CA mois en cours</CardDescription>
                  <CardTitle style={{fontSize:36, fontWeight:800, color:'#d4a843'}}>
                    {(() => {
                      const now = new Date();
                      const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
                      const current = monthlyStats.find(m => m.monthKey === key);
                      return (current?.revenue || 0).toLocaleString('fr-FR', { maximumFractionDigits: 0 });
                    })()}€
                  </CardTitle>
                  <p style={{fontSize:12, color:'#d4a843', marginTop:4}}>Mois actuel</p>
                </CardHeader>
              </Card>

              {/* Panier moyen */}
              <Card style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:'1px solid rgba(99,102,241,0.25)', borderRadius:16}}>
                <CardHeader className="pb-3">
                  <CardDescription style={{color:'#a09d95', fontSize:12, textTransform:'uppercase', letterSpacing:'0.1em'}}>Panier moyen</CardDescription>
                  <CardTitle style={{fontSize:36, fontWeight:800, color:'#818cf8'}}>
                    {statsTotals.confirmedCount > 0
                      ? `${statsTotals.averageBasket.toLocaleString('fr-FR')}€`
                      : "—"}
                  </CardTitle>
                  <p style={{fontSize:12, color:'#818cf8', marginTop:4}}>Par réservation</p>
                </CardHeader>
              </Card>
            </div>

            {/* Graphique CA + tableau mois par mois */}
            <StatsChartSection monthlyStats={monthlyStats} />

            {/* Taux d'occupation par véhicule */}
            <Card style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:'1px solid rgba(212,168,67,0.15)', borderRadius:16}}>
              <CardHeader>
                <CardTitle style={{color:'#f1f0ee', fontSize:16, fontWeight:700}}>Taux d'occupation par véhicule</CardTitle>
                <CardDescription style={{color:'#a09d95'}}>
                  Calculé sur les 30 derniers jours (réservations confirmées + terminées{excludeOwnerStats ? ' • hors propriétaire' : ''})
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-5">
                  {cars.map(car => {
                    let rate = 0;
                    let revenue = 0;

                    if (statsVehicleStats !== null) {
                      const carStat = statsVehicleStats[car.id];
                      rate = carStat?.occupancyRate || 0;
                      revenue = carStat?.revenue || 0;
                    } else {
                      const now = new Date();
                      const past30start = new Date(now); past30start.setDate(past30start.getDate() - 30);
                      const ownerEmailLower = ownerStatsInfo.ownerEmail.trim().toLowerCase();
                      const carBookings = bookings.filter(b =>
                        b.carId === car.id &&
                        (b.status === "confirmed" || b.status === "completed") &&
                        (!excludeOwnerStats || (b.userEmail || '').trim().toLowerCase() !== ownerEmailLower)
                      );
                      const bookedDays = new Set<string>();
                      carBookings.forEach(b => {
                        const s = new Date(b.startDate), e = new Date(b.endDate);
                        const cur = new Date(Math.max(s.getTime(), past30start.getTime()));
                        const end = new Date(Math.min(e.getTime(), now.getTime()));
                        while (cur <= end) {
                          bookedDays.add(cur.toISOString().slice(0,10));
                          cur.setDate(cur.getDate() + 1);
                        }
                      });
                      rate = Math.round((bookedDays.size / 30) * 100);
                      revenue = carBookings.reduce((s, b) => s + (Number(b.totalPrice) || 0), 0);
                    }
                    const barColor = rate > 70 ? '#22c55e' : rate > 40 ? '#d4a843' : '#94a3b8';
                    return (
                      <div key={car.id} className="space-y-2">
                        <div className="flex justify-between items-center">
                          <span style={{fontWeight:600, color:'#f1f0ee', fontSize:14}}>{car.brand} {car.model}</span>
                          <div className="flex items-center gap-3">
                            <span style={{color:'#a09d95', fontSize:13}}>{revenue.toFixed(0)}€ générés</span>
                            <span style={{fontWeight:700, color:barColor, fontSize:14, minWidth:40, textAlign:'right'}}>{rate}%</span>
                          </div>
                        </div>
                        <div style={{height:8, borderRadius:999, background:'rgba(255,255,255,0.07)', overflow:'hidden'}}>
                          <div
                            style={{
                              height:'100%',
                              width:`${rate}%`,
                              borderRadius:999,
                              background:barColor,
                              transition:'width 0.6s ease',
                              boxShadow:`0 0 8px ${barColor}60`
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {cars.length === 0 && <p style={{color:'#a09d95', fontSize:13}}>Aucun véhicule enregistré</p>}
                </div>
              </CardContent>
            </Card>

            {/* Répartition par statut */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {(["pending","confirmed","cancelled","completed"] as const).map(s => {
                const ownerEmailLower = ownerStatsInfo.ownerEmail.trim().toLowerCase();
                const count = statsStatusCounts !== null
                  ? statsStatusCounts[s]
                  : bookings.filter(b =>
                      b.status === s &&
                      (!excludeOwnerStats || (b.userEmail || '').trim().toLowerCase() !== ownerEmailLower)
                    ).length;
                const labels: Record<string,string> = {pending:"En attente",confirmed:"Confirmées",cancelled:"Annulées",completed:"Terminées"};
                const borders: Record<string,string> = {pending:'rgba(245,158,11,0.3)',confirmed:'rgba(34,197,94,0.3)',cancelled:'rgba(239,68,68,0.3)',completed:'rgba(99,102,241,0.3)'};
                const colors: Record<string,string> = {pending:'#f59e0b',confirmed:'#22c55e',cancelled:'#ef4444',completed:'#818cf8'};
                return (
                  <Card key={s} style={{background:'linear-gradient(135deg, rgba(35,32,28,0.95), rgba(28,25,20,0.98))', border:`1px solid ${borders[s]}`, borderRadius:16}}>
                    <CardHeader className="pb-2">
                      <CardDescription style={{color:'#a09d95', fontSize:11, textTransform:'uppercase', letterSpacing:'0.08em'}}>{labels[s]}</CardDescription>
                      <CardTitle style={{fontSize:40, fontWeight:800, color:colors[s]}}>{count}</CardTitle>
                    </CardHeader>
                  </Card>
                );
              })}
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* Modal pour afficher l'image en grand */}
      {selectedImage && (
        <div
          className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4"
          onClick={() => setSelectedImage(null)}
        >
          <div className="relative max-w-5xl max-h-full">
            <img
              src={selectedImage}
              alt="Document agrandi"
              className="max-w-full max-h-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
            <button
              onClick={() => setSelectedImage(null)}
              className="absolute top-4 right-4 bg-white/20 hover:bg-white/30 rounded-full p-2 text-white transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>
        </div>
      )}

      {/* Modal pour afficher le calendrier de disponibilité */}
      {showCalendar && selectedCarForCalendar && (
        <Dialog open={showCalendar} onOpenChange={setShowCalendar}>
          <DialogContent className="max-w-6xl max-h-[90vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle className="text-2xl font-bold">
                Calendrier de disponibilité - {selectedCarForCalendar.brand} {selectedCarForCalendar.model}
              </DialogTitle>
              <DialogDescription>
                Visualisez les disponibilités de ce véhicule
              </DialogDescription>
            </DialogHeader>

            <div className="mt-6">
              <GlobalCalendar 
                cars={[selectedCarForCalendar]} 
                bookings={bookings.filter(b => b.carId === selectedCarForCalendar.id)} 
              />
            </div>

            <div className="flex justify-end mt-6 pt-4 border-t">
              <Button variant="outline" onClick={() => setShowCalendar(false)}>
                Fermer
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal pour proposer une modification (Admin vers Client) */}
      <Dialog open={showProposeMod} onOpenChange={setShowProposeMod}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Proposer une modification au client</DialogTitle>
            <DialogDescription>
              Le client recevra une notification pour accepter ou refuser ces changements.
            </DialogDescription>
          </DialogHeader>
          
          <div className="grid md:grid-cols-2 gap-4 py-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Date de début</label>
              <Input 
                type="date" 
                value={modProposalForm.startDate} 
                onChange={(e) => setModProposalForm({...modProposalForm, startDate: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Date de fin</label>
              <Input 
                type="date" 
                value={modProposalForm.endDate} 
                onChange={(e) => setModProposalForm({...modProposalForm, endDate: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Heure récupération</label>
              <Input 
                type="time" 
                value={modProposalForm.pickupTime} 
                onChange={(e) => setModProposalForm({...modProposalForm, pickupTime: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Heure retour</label>
              <Input 
                type="time" 
                value={modProposalForm.dropoffTime} 
                onChange={(e) => setModProposalForm({...modProposalForm, dropoffTime: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Lieu récupération</label>
              <Input 
                value={modProposalForm.pickupLocation} 
                onChange={(e) => setModProposalForm({...modProposalForm, pickupLocation: e.target.value})}
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Lieu retour</label>
              <Input 
                value={modProposalForm.dropoffLocation} 
                onChange={(e) => setModProposalForm({...modProposalForm, dropoffLocation: e.target.value})}
              />
            </div>
            <div className="md:col-span-2 space-y-2">
              <label className="text-sm font-medium">Notes / Justification</label>
              <Input 
                placeholder="Ex: Véhicule indisponible, nous vous proposons ces dates..."
                value={modProposalForm.notes} 
                onChange={(e) => setModProposalForm({...modProposalForm, notes: e.target.value})}
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button variant="outline" onClick={() => setShowProposeMod(false)}>Annuler</Button>
            <Button 
              onClick={async () => {
                if (!selectedBookingForMod) return;
                try {
                  const response = await fetch(`${API_URL}/bookings/${selectedBookingForMod.id}/modifications`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      changes: modProposalForm,
                      requestedBy: user?.id,
                      isAdminProposal: true
                    })
                  });
                  if (response.ok) {
                    alert("Proposition envoyée au client !");
                    setShowProposeMod(false);
                    // Rafraîchir les modifications si nécessaire
                    fetch(`${API_URL}/bookings/modifications/all`)
                      .then(res => res.json())
                      .then(data => {
                        if (Array.isArray(data)) {
                          const mappedModifications = data.map((m: any) => ({
                            id: m.id.toString(),
                            bookingId: m.booking_id.toString(),
                            requestedBy: m.requested_by.toString(),
                            requestedAt: m.created_at,
                            changes: m.changes,
                            status: m.status,
                            rejectionReason: m.rejection_reason,
                            is_admin_proposal: m.is_admin_proposal
                          }));
                          setModificationRequests(mappedModifications);
                        }
                      });
                  } else {
                    const errorData = await response.json().catch(() => ({}));
                    console.error("Erreur API Modification:", errorData);
                    alert(`Erreur lors de l'envoi: ${errorData.details || errorData.error || response.statusText}`);
                  }
                } catch (e) {
                  console.error(e);
                  alert("Erreur de connexion : " + (e instanceof Error ? e.message : String(e)));
                }
              }}
            >
              Envoyer la proposition
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Dialog d'Édition Complète d'un Véhicule */}
      <Dialog open={!!editingCar} onOpenChange={() => setEditingCar(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <Edit className="w-5 h-5 text-primary" /> Modifier {editingCar?.brand} {editingCar?.model}
            </DialogTitle>
            <DialogDescription>
              Modifiez la description, les options, l'image et les tarifs affichés sur la fiche du véhicule
            </DialogDescription>
          </DialogHeader>

          {editingCar && (
            <div className="space-y-6 mt-4">
              {/* Image Drag & Drop */}
              <div>
                <label className="text-sm font-medium mb-2 block">Image du véhicule (Glisser-Déposer ou Parcourir)</label>
                <div 
                  className="border-2 border-dashed border-primary/30 hover:border-primary rounded-xl p-4 text-center cursor-pointer transition-colors bg-secondary/10 flex flex-col items-center justify-center relative min-h-[140px]"
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={(e) => {
                    e.preventDefault(); e.stopPropagation();
                    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
                      const file = e.dataTransfer.files[0];
                      if (file.type.startsWith('image/')) {
                        const reader = new FileReader();
                        reader.onload = (uploadEvent) => {
                          const result = uploadEvent.target?.result as string;
                          setEditCarImagePreview(result);
                          setEditCarForm(prev => ({ ...prev, image_url: result }));
                        };
                        reader.readAsDataURL(file);
                      }
                    }
                  }}
                  onClick={() => {
                    const fileInput = document.getElementById('edit-car-image-input') as HTMLInputElement;
                    if (fileInput) fileInput.click();
                  }}
                >
                  <input 
                    id="edit-car-image-input" 
                    type="file" 
                    accept="image/*" 
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        const file = e.target.files[0];
                        const reader = new FileReader();
                        reader.onload = (uploadEvent) => {
                          const result = uploadEvent.target?.result as string;
                          setEditCarImagePreview(result);
                          setEditCarForm(prev => ({ ...prev, image_url: result }));
                        };
                        reader.readAsDataURL(file);
                      }
                    }}
                  />
                  {editCarImagePreview ? (
                    <div className="relative group w-full max-w-xs h-36 rounded-lg overflow-hidden border">
                      <img src={editCarImagePreview} alt="Aperçu" className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-semibold">
                        Cliquer pour modifier l'image
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Upload className="w-8 h-8 text-primary mx-auto opacity-70" />
                      <p className="text-xs font-semibold">Glissez une nouvelle image ou cliquez pour parcourir</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Marque, Modèle, Tag */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="text-xs font-medium mb-1 block">Marque</label>
                  <Input 
                    value={editCarForm.brand}
                    onChange={(e) => setEditCarForm({ ...editCarForm, brand: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Modèle</label>
                  <Input 
                    value={editCarForm.model}
                    onChange={(e) => setEditCarForm({ ...editCarForm, model: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Badge / Tag</label>
                  <Input 
                    value={editCarForm.tag}
                    onChange={(e) => setEditCarForm({ ...editCarForm, tag: e.target.value })}
                  />
                </div>
              </div>

              {/* Description & Options */}
              <div className="space-y-3 pt-2 border-t">
                <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                  <FileText className="w-4 h-4" /> Description & Équipements
                </h4>
                <div>
                  <label className="text-xs font-medium mb-1 block">Description détaillée affichée sur le site</label>
                  <textarea
                    className="w-full min-h-[90px] rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary"
                    placeholder="Description du véhicule..."
                    value={editCarForm.description}
                    onChange={(e) => setEditCarForm({ ...editCarForm, description: e.target.value })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium mb-1 block">Options & Équipements (GPS, Sièges chauffants...)</label>
                  <div className="flex gap-2 mb-2">
                    <Input
                      placeholder="Ajouter une option..."
                      value={editCarFeatureInput}
                      onChange={(e) => setEditCarFeatureInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && editCarFeatureInput.trim()) {
                          e.preventDefault();
                          if (!editCarFeatures.includes(editCarFeatureInput.trim())) {
                            setEditCarFeatures(prev => [...prev, editCarFeatureInput.trim()]);
                          }
                          setEditCarFeatureInput("");
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        if (editCarFeatureInput.trim() && !editCarFeatures.includes(editCarFeatureInput.trim())) {
                          setEditCarFeatures(prev => [...prev, editCarFeatureInput.trim()]);
                          setEditCarFeatureInput("");
                        }
                      }}
                    >+</Button>
                  </div>
                  {editCarFeatures.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {editCarFeatures.map((f, i) => (
                        <span key={i} className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-primary/10 text-primary text-xs font-medium border border-primary/20">
                          {f}
                          <button
                            type="button"
                            onClick={() => setEditCarFeatures(prev => prev.filter((_, idx) => idx !== i))}
                            className="hover:text-red-400 transition-colors ml-1 font-bold"
                          >×</button>
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Caution & Conditions */}
              <div className="space-y-3 pt-2 border-t">
                <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                  <Shield className="w-4 h-4" /> Caution & Conditions
                </h4>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs font-medium mb-1 block">Caution (€)</label>
                    <Input 
                      type="number" 
                      placeholder="ex: 1500" 
                      value={editCarForm.caution_amount}
                      onChange={(e) => setEditCarForm({ ...editCarForm, caution_amount: e.target.value })}
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Permis min. (années)</label>
                    <Input 
                      type="number" 
                      placeholder="ex: 2" 
                      value={editCarForm.min_license_years}
                      onChange={(e) => setEditCarForm({ ...editCarForm, min_license_years: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Grille Tarifaire */}
              <div className="space-y-3 pt-2 border-t">
                <h4 className="text-sm font-bold text-primary flex items-center gap-2">
                  <Euro className="w-4 h-4" /> Grille Tarifaire (€)
                </h4>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix / Jour (€) *</label>
                    <Input type="number" value={editCarForm.price_per_day} onChange={(e) => setEditCarForm({ ...editCarForm, price_per_day: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 24H (€)</label>
                    <Input type="number" value={editCarForm.price_24h} onChange={(e) => setEditCarForm({ ...editCarForm, price_24h: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 48H (€)</label>
                    <Input type="number" value={editCarForm.price_48h} onChange={(e) => setEditCarForm({ ...editCarForm, price_48h: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 48H WK (€)</label>
                    <Input type="number" value={editCarForm.price_48h_wk} onChange={(e) => setEditCarForm({ ...editCarForm, price_48h_wk: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 72H WK (€)</label>
                    <Input type="number" value={editCarForm.price_72h_wk} onChange={(e) => setEditCarForm({ ...editCarForm, price_72h_wk: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix Lun.-Ven. (€)</label>
                    <Input type="number" value={editCarForm.price_mon_fri} onChange={(e) => setEditCarForm({ ...editCarForm, price_mon_fri: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 7 Jours (€)</label>
                    <Input type="number" placeholder="Sur devis si vide" value={editCarForm.weekly_price} onChange={(e) => setEditCarForm({ ...editCarForm, weekly_price: e.target.value })} />
                  </div>
                  <div>
                    <label className="text-xs font-medium mb-1 block">Prix 1 Mois (€)</label>
                    <Input type="number" placeholder="Sur devis si vide" value={editCarForm.monthly_price} onChange={(e) => setEditCarForm({ ...editCarForm, monthly_price: e.target.value })} />
                  </div>
                </div>
              </div>

              {/* Configuration de la Promotion */}
              <div className="space-y-4 pt-4 border-t">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-orange-500/10 flex items-center justify-center text-orange-500">
                      🔥
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-foreground">Promotion sur ce véhicule</h4>
                      <p className="text-xs text-muted-foreground">Applique un prix barré avec réduction sur le site et le simulateur</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-muted-foreground">{editCarForm.has_promo ? "Active" : "Désactivée"}</span>
                    <input
                      type="checkbox"
                      checked={editCarForm.has_promo}
                      onChange={(e) => setEditCarForm({ ...editCarForm, has_promo: e.target.checked })}
                      className="w-5 h-5 accent-primary rounded cursor-pointer"
                    />
                  </div>
                </div>

                {editCarForm.has_promo && (
                  <div className="p-4 rounded-xl bg-gradient-to-br from-orange-500/5 via-card to-background border border-orange-500/20 space-y-4 animate-in fade-in duration-200">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="text-xs font-bold uppercase text-muted-foreground mb-1 block">Type de Réduction</label>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => setEditCarForm({ ...editCarForm, promo_type: "percentage" })}
                            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border ${
                              editCarForm.promo_type === "percentage"
                                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                : "bg-secondary/40 border-border/40 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            % Pourcentage
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditCarForm({ ...editCarForm, promo_type: "fixed" })}
                            className={`py-2 px-3 rounded-lg text-xs font-bold transition-all border ${
                              editCarForm.promo_type === "fixed"
                                ? "bg-primary text-primary-foreground border-primary shadow-sm"
                                : "bg-secondary/40 border-border/40 text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            € Montant fixe
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold uppercase text-muted-foreground mb-1 block">
                          Valeur de la réduction ({editCarForm.promo_type === "percentage" ? "%" : "€ / jour"})
                        </label>
                        <div className="relative">
                          <Input
                            type="number"
                            min="0"
                            placeholder={editCarForm.promo_type === "percentage" ? "ex: 20" : "ex: 30"}
                            value={editCarForm.promo_value}
                            onChange={(e) => setEditCarForm({ ...editCarForm, promo_value: e.target.value })}
                            className="pr-10 border-orange-500/30 focus:border-orange-500"
                          />
                          <span className="absolute right-3 top-2.5 text-xs font-bold text-orange-400">
                            {editCarForm.promo_type === "percentage" ? "%" : "€"}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Aperçu en direct */}
                    {(() => {
                      const rawP = parseFloat(editCarForm.price_per_day) || 0;
                      const val = parseFloat(editCarForm.promo_value) || 0;
                      if (rawP > 0 && val > 0) {
                        const discount = editCarForm.promo_type === "percentage"
                          ? Math.round((rawP * val) / 100)
                          : Math.min(rawP, val);
                        const finalP = Math.max(0, rawP - discount);
                        return (
                          <div className="flex items-center justify-between p-3 rounded-lg bg-orange-500/10 border border-orange-500/20 text-xs">
                            <span className="text-muted-foreground font-medium">Aperçu du tarif promo affiché :</span>
                            <div className="flex items-baseline gap-2">
                              <span className="line-through text-muted-foreground/70 font-semibold">{rawP}€</span>
                              <span className="text-lg font-black text-orange-500">{finalP}€ / jour</span>
                              <span className="px-2 py-0.5 rounded-full bg-orange-500 text-white font-black text-[10px]">
                                -{editCarForm.promo_type === "percentage" ? `${val}%` : `${val}€`}
                              </span>
                            </div>
                          </div>
                        );
                      }
                      return null;
                    })()}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-3 justify-end pt-4 border-t">
                <Button variant="outline" onClick={() => setEditingCar(null)}>Annuler</Button>
                <Button 
                  onClick={async () => {
                    try {
                      const response = await fetch(`${API_URL}/cars/${editingCar.id}`, {
                        method: 'PUT',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          brand: editCarForm.brand,
                          model: editCarForm.model,
                          tag: editCarForm.tag,
                          price_per_day: editCarForm.price_per_day ? parseFloat(editCarForm.price_per_day) : undefined,
                          price_24h: editCarForm.price_24h ? parseFloat(editCarForm.price_24h) : null,
                          price_48h: editCarForm.price_48h ? parseFloat(editCarForm.price_48h) : null,
                          price_48h_wk: editCarForm.price_48h_wk ? parseFloat(editCarForm.price_48h_wk) : null,
                          price_72h_wk: editCarForm.price_72h_wk ? parseFloat(editCarForm.price_72h_wk) : null,
                          price_mon_fri: editCarForm.price_mon_fri ? parseFloat(editCarForm.price_mon_fri) : null,
                          weekly_price: editCarForm.weekly_price ? parseFloat(editCarForm.weekly_price) : null,
                          monthly_price: editCarForm.monthly_price ? parseFloat(editCarForm.monthly_price) : null,
                          caution_amount: editCarForm.caution_amount ? parseInt(editCarForm.caution_amount) : null,
                          min_license_years: editCarForm.min_license_years ? parseInt(editCarForm.min_license_years) : null,
                          description: editCarForm.description || null,
                          features: editCarFeatures,
                          image_url: editCarForm.image_url,
                          has_promo: editCarForm.has_promo,
                          promo_type: editCarForm.promo_type,
                          promo_value: editCarForm.promo_value ? parseFloat(editCarForm.promo_value) : 0,
                        })
                      });

                      if (response.ok) {
                        await verifyCarPromotion(String(editingCar.id), editCarForm);
                        setCars(prev => prev.map(c => c.id === editingCar.id ? {
                          ...c,
                          brand: editCarForm.brand,
                          model: editCarForm.model,
                          tag: editCarForm.tag,
                          price: parseFloat(editCarForm.price_per_day),
                          price_24h: editCarForm.price_24h ? parseFloat(editCarForm.price_24h) : undefined,
                          price_48h: editCarForm.price_48h ? parseFloat(editCarForm.price_48h) : undefined,
                          price_48h_wk: editCarForm.price_48h_wk ? parseFloat(editCarForm.price_48h_wk) : undefined,
                          price_72h_wk: editCarForm.price_72h_wk ? parseFloat(editCarForm.price_72h_wk) : undefined,
                          price_mon_fri: editCarForm.price_mon_fri ? parseFloat(editCarForm.price_mon_fri) : undefined,
                          weeklyPrice: editCarForm.weekly_price ? parseFloat(editCarForm.weekly_price) : undefined,
                          monthlyPrice: editCarForm.monthly_price ? parseFloat(editCarForm.monthly_price) : undefined,
                          caution_amount: editCarForm.caution_amount ? parseInt(editCarForm.caution_amount) : undefined,
                          min_license_years: editCarForm.min_license_years ? parseInt(editCarForm.min_license_years) : undefined,
                          description: editCarForm.description,
                          features: editCarFeatures,
                          imageUrl: editCarForm.image_url || c.imageUrl,
                          has_promo: editCarForm.has_promo,
                          promo_type: editCarForm.promo_type,
                          promo_value: editCarForm.promo_value ? parseFloat(editCarForm.promo_value) : 0,
                        } : c));
                        alert("Fiche du véhicule mise à jour avec succès !");
                        setEditingCar(null);
                      } else {
                        alert("Erreur lors de la mise à jour");
                      }
                    } catch (e) {
                      console.error(e);
                      alert(e instanceof Error ? e.message : "Erreur lors de la mise à jour");
                    }
                  }}
                >
                  Enregistrer les modifications
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog Code Promo */}
      <Dialog open={showPromoDialog} onOpenChange={setShowPromoDialog}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingPromoCode ? 'Modifier le code promo' : 'Nouveau code promo'}</DialogTitle>
            <DialogDescription>
              {editingPromoCode ? 'Modifiez les détails du code promo' : 'Créez un nouveau code promotionnel'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-muted-foreground">Véhicules concernés</label>
              <select
                value={promoForm.car_id}
                onChange={(e) => setPromoForm({...promoForm, car_id: e.target.value})}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
              >
                <option value="">Toute la flotte</option>
                {cars.map(car => (
                  <option key={car.id} value={String(car.id)}>{car.brand} {car.model}</option>
                ))}
              </select>
              <p className="text-xs text-muted-foreground">Choisissez une voiture, ou laissez « Toute la flotte ».</p>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-muted-foreground">Code</label>
              <Input 
                value={promoForm.code}
                onChange={(e) => setPromoForm({...promoForm, code: e.target.value.toUpperCase()})}
                placeholder="SUMMER10"
                className="uppercase"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Type</label>
                <select 
                  value={promoForm.discount_type}
                  onChange={(e) => setPromoForm({...promoForm, discount_type: e.target.value})}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="percentage">Pourcentage (%)</option>
                  <option value="fixed">Montant fixe (€)</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Valeur</label>
                <Input 
                  type="number"
                  value={promoForm.discount_value}
                  onChange={(e) => setPromoForm({...promoForm, discount_value: e.target.value})}
                  placeholder={promoForm.discount_type === 'percentage' ? "10" : "50"}
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Max utilisations</label>
                <Input 
                  type="number"
                  value={promoForm.max_uses}
                  onChange={(e) => setPromoForm({...promoForm, max_uses: e.target.value})}
                  placeholder="Illimité si vide"
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Montant minimum (€)</label>
                <Input 
                  type="number"
                  value={promoForm.min_booking_amount}
                  onChange={(e) => setPromoForm({...promoForm, min_booking_amount: e.target.value})}
                  placeholder="0"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Valide à partir de</label>
                <Input 
                  type="datetime-local"
                  value={promoForm.valid_from}
                  onChange={(e) => setPromoForm({...promoForm, valid_from: e.target.value})}
                />
              </div>
              <div className="space-y-2">
                <label className="text-xs font-bold uppercase text-muted-foreground">Valide jusqu'au</label>
                <Input 
                  type="datetime-local"
                  value={promoForm.valid_until}
                  onChange={(e) => setPromoForm({...promoForm, valid_until: e.target.value})}
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-bold uppercase text-muted-foreground">Description</label>
              <textarea 
                className="w-full min-h-[60px] p-3 text-sm rounded-xl border bg-secondary/30 focus:outline-none focus:ring-2 focus:ring-primary/50"
                value={promoForm.description}
                onChange={(e) => setPromoForm({...promoForm, description: e.target.value})}
                placeholder="Description optionnelle..."
              />
            </div>
            <div className="flex items-center gap-3">
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={promoForm.is_active}
                  onChange={(e) => setPromoForm({...promoForm, is_active: e.target.checked})}
                  className="sr-only peer"
                />
                <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-2 peer-focus:ring-primary/20 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-primary"></div>
              </label>
              <span className="text-sm">Code actif</span>
            </div>
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="outline" onClick={() => setShowPromoDialog(false)}>
              Annuler
            </Button>
            <Button onClick={savePromoCode}>
              {editingPromoCode ? 'Mettre à jour' : 'Créer'}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Admin;
