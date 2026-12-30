export interface SiteInfo {
  name: string; trainer: string; url: string; phone: string; email: string; max: string; vk: string;
  address: string; mapLat: number; mapLon: number; workHours: string; operator: string;
}
export interface Service { id: number; title: string; description: string; format: string }
export interface Tariff {
  id: number; service_id: number; title: string; description: string; price: number; sessions_count: number;
  is_featured: boolean; service_title: string;
}
export interface Review { id: number; client_name: string; text: string; rating: number }
export interface Content {
  site: SiteInfo;
  integrations: { ymapsKey: string; metrikaId: number };
  services: Service[]; tariffs: Tariff[]; reviews: Review[];
}
export interface User { id: number; login: string; fullName: string; role: string; roleName: string; permissions: string[] }
