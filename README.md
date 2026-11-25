# ImageFlow

ImageFlow is a React dashboard for monitoring an existing serverless image-processing and OCR pipeline. It displays real processed-image records from the deployed API; it does not use sample dashboard data.

## Development

```sh
npm install
npm run dev
```

Create a production build with `npm run build`, and run the project checks with `npm run lint`.

## AWS data

The dashboard fetches `GET https://u1bqxbku35.execute-api.ap-south-1.amazonaws.com/images` when it loads. Refresh requests fresh records and pre-signed thumbnail URLs. The UI calculates its totals and success rate from the returned array, and supports filename search, status filters, and full OCR-text inspection.

The displayed workflow is S3 image upload → Lambda → Pillow thumbnail generation → Tesseract OCR → DynamoDB → API Gateway → React dashboard. The dashboard does not configure or modify AWS resources.

## Image uploads

The dashboard upload dialog supports JPG, JPEG, and PNG selection, drag-and-drop, file details, and a local preview. It requests a pre-signed URL from `POST /upload-url` with the selected filename and MIME type, then sends the raw file to S3 using `PUT` and the same `Content-Type`. The application polls `GET /images` for the returned `image_key`, updates dashboard statistics and records, and displays the actual returned status, OCR text, and thumbnail.

Uploads require the API Gateway endpoint and S3 bucket CORS policies to permit the browser's POST and PUT requests. A pre-signed URL is never displayed or logged by the application. If a signed URL expires or the upload fails, retrying requests a new URL. If processing does not appear before polling times out, the dialog reports that the S3 upload succeeded but processing is still pending and allows a later refresh.
