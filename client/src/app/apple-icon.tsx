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
            <path d="M0 0V-3" />
            <path strokeWidth="1.15" d="M-3 -12.6V-7M-1 -12.6V-7M1 -12.6V-7M3 -12.6V-7" />
            <path stroke="none" fill="#fde68a" d="M-3.575 -8V-6.6C-3.575 -4.1 -1.4 -3.9 -1 -2H1C1.4 -3.9 3.575 -4.1 3.575 -6.6V-8Z" />
          </g>
        </svg>
      </div>
    ),
    { ...size }
  );
}
