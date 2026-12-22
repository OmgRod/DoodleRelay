import { initialsOf } from "@/lib/relay/tones";

export default function UserAvatar({ profileImage, name, size = 8, className = "" }) {
  const initials = initialsOf(name);
  return (
    <span
      className={`flex shrink-0 items-center justify-center rounded-full overflow-hidden text-xs font-semibold text-white ${className}`}
      style={{
        width: size === 4 ? 16 : size === 5 ? 20 : size === 6 ? 24 : size === 7 ? 28 : size === 9 ? 36 : size === 14 ? 56 : 32,
        height: size === 4 ? 16 : size === 5 ? 20 : size === 6 ? 24 : size === 7 ? 28 : size === 9 ? 36 : size === 14 ? 56 : 32,
      }}
      aria-label={name || "Profile"}
    >
      {profileImage ? (
        <img
          src={profileImage}
          alt={name || "Profile picture"}
          className="h-full w-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
}
