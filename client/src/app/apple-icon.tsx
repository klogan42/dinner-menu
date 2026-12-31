import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "linear-gradient(135deg, #92400e, #78350f)",
        }}
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="110"
          height="110"
          viewBox="0 0 24 24"
          fill="none"
          stroke="#fde68a"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M15 15 3.3 3.3a4.2 4.2 0 0 0 0 6l7.3 7.3c.7.7 2 .7 2.8 0L15 15Zm0 0 7 7" />
          <path d="m2.1 21.8 6.4-6.3" />
          <g transform="translate(12 12) rotate(45)">
            <path d="M0 0V-4" />
            <path strokeWidth="1.1" d="M-3.9 -9.3V-7.2A2.7 2.7 0 0 0 -1.2 -4.5H1.2A2.7 2.7 0 0 0 3.9 -7.2V-9.3M-1.3 -9.3V-4.5M1.3 -9.3V-4.5" />
            <path strokeWidth="0.3" fill="#fde68a" d="M-3.9 -12.3 -2.9 -9.7 -3.9 -8.9 -4.9 -9.7ZM-1.3 -12.3 -0.3 -9.7 -1.3 -8.9 -2.3 -9.7ZM1.3 -12.3 2.3 -9.7 1.3 -8.9 0.3 -9.7ZM3.9 -12.3 4.9 -9.7 3.9 -8.9 2.9 -9.7Z" />
          </g>
        </svg>
      </div>
    ),
    { ...size }
  );
}
