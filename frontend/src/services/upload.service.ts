import { apiClient } from "./api-client";

export interface UploadResponse {
  url: string;
  filename: string;
  message?: string;
}

export const fileToBase64 = (file: File): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = (error) => reject(error);
  });

export const uploadService = {
  async uploadProductImage(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiClient.post<UploadResponse>("/upload/product", formData, {
      timeout: 45000,
      headers: {
        "Content-Type": undefined,
      },
    });
    return res.data;
  },

  async uploadLogo(file: File): Promise<UploadResponse> {
    const formData = new FormData();
    formData.append("file", file);
    const res = await apiClient.post<UploadResponse>("/upload/logo", formData, {
      timeout: 45000,
      headers: {
        "Content-Type": undefined,
      },
    });
    return res.data;
  },
};
