import argparse
import requests
import json
import base64
import os
import time

def main():
    parser = argparse.ArgumentParser(description="Tool tự động tạo ảnh trên Google Flow Labs / Gemini (Dùng SDK REST)")
    parser.add_argument("input_file", help="File chứa danh sách prompt (mỗi dòng một prompt)")
    parser.add_argument("output_dir", help="Thư mục chứa ảnh đầu ra")
    parser.add_argument("--model", default="imagen-3.0-generate-001", help="Model tạo ảnh (vd: imagen-3.0-generate-001)")
    parser.add_argument("--aspect_ratio", default="1:1", help="Tỷ lệ khung hình (VD: 16:9, 1:1)")
    parser.add_argument("--api_key", required=True, help="API Key của Google Gemini")

    args = parser.parse_args()

    if not os.path.exists(args.output_dir):
        os.makedirs(args.output_dir)

    with open(args.input_file, "r", encoding="utf-8") as f:
        prompts = [line.strip() for line in f if line.strip()]

    print(f"Tổng số prompt: {len(prompts)}")

    for i, prompt in enumerate(prompts):
        print(f"[{i+1}/{len(prompts)}] Generating image for prompt: {prompt}")

        # Call Gemini Generative Language API for Imagen 3
        api_url = f"https://generativelanguage.googleapis.com/v1beta/models/{args.model}:predict?key={args.api_key}"

        payload = {
            "instances": [
                {
                    "prompt": prompt
                }
            ],
            "parameters": {
                 "sampleCount": 1,
                 "aspectRatio": args.aspect_ratio
            }
        }

        try:
            response = requests.post(api_url, json=payload, headers={"Content-Type": "application/json"})
            response.raise_for_status()
            data = response.json()

            # The API returns predictions list
            if "predictions" in data and len(data["predictions"]) > 0:
                img_data_base64 = data["predictions"][0].get("bytesBase64Encoded")
                if not img_data_base64:
                    print("Unexpected response format, no image bytes found")
                    continue

                img_data = base64.b64decode(img_data_base64)

                # Assume jpeg for Gemini Imagen models based on web client code
                ext = "jpg"

                output_file = os.path.join(args.output_dir, f"image_{i+1}.{ext}")
                with open(output_file, "wb") as img_f:
                    img_f.write(img_data)

                print(f"Saved to {output_file}")
            else:
                print(f"Failed to generate image: {data}")

        except requests.exceptions.HTTPError as e:
             print(f"HTTP Error generating image: {e}")
             try:
                 print(e.response.json())
             except Exception:
                 pass
        except Exception as e:
            print(f"Error generating image: {e}")

        # Optional sleep to avoid rate limits
        time.sleep(2)

if __name__ == "__main__":
    main()
