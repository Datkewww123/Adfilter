export interface LayerConfig {
  /** Lớp 1: Bật/tắt lọc dữ liệu quảng cáo tại nguồn */
  defuserEnabled: boolean;
  /** Lớp 2: Bật/tắt Cosmetic Filter ẩn banner/overlay */
  cosmeticEnabled: boolean;
  /** Lớp 3: Bật/tắt Visual Mask che khung hình khi quảng cáo lọt */
  visualMaskEnabled: boolean;
  /** Lớp 4: Bật/tắt Fast-Seek tua 16x dự phòng */
  fastSeekFallback: boolean;
}

export const defaultLayerConfig: LayerConfig = {
  defuserEnabled: true,
  cosmeticEnabled: true,
  visualMaskEnabled: true,
  fastSeekFallback: true,
};

export const LAYER_CONFIG_KEY = 'adfilter_layer_config';
