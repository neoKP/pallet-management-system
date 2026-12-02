import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { UserRound, Lock, LogIn, X, Loader2, Eye, EyeOff, ChevronDown, ShieldCheck } from 'lucide-react';
import { User } from '../../types';
import { AUTHORIZED_USERS } from '../../constants';
import { signIn, LoginError } from '../../services/authService';

interface LoginScreenProps {
    onLogin: (user: User) => void;
    onClose?: () => void;
    isModal?: boolean;
    isDarkMode?: boolean;
}

/**
 * หน้าเข้าสู่ระบบ — ออกแบบใหม่ตามโลโก้บริษัท (แผนพัฒนา D9 · 2 ธ.ค. 69)
 * สีจากโลโก้ : น้ำเงินเข้ม #0B1F5E · น้ำเงิน #0A4FE0 · ทอง #E0A100 / #F5C518
 * โลโก้เต็มวางบนพื้นขาว (คำว่า LOGISTICS & TRANSPORT สีเข้มจะกลืนกับพื้นน้ำเงิน)
 * การตรวจรหัสยังเหมือนเดิมทุกอย่าง (Firebase Authentication)
 */
const NAVY = '#0B1F5E';
const BLUE = '#0A4FE0';

const LoginScreen: React.FC<LoginScreenProps> = ({ onLogin, onClose, isModal }) => {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    // รอ Firebase ยืนยันสถานะ — ถ้าผ่านแล้ว App จะเปลี่ยนหน้าเอง (หน้านี้ถูกถอดออก)
    // ถ้าครบเวลาแล้วยังอยู่หน้านี้ แปลว่าการยืนยันไม่ผ่าน ให้ผู้ใช้ลองใหม่ได้
    const settleTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const mounted = useRef(true);
    useEffect(() => {
        mounted.current = true;
        return () => {
            mounted.current = false;
            clearTimeout(settleTimer.current);
        };
    }, []);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        setIsLoading(true);
        setError('');

        if (!username) {
            setError('กรุณาเลือกบัญชีผู้ใช้');
            setIsLoading(false);
            return;
        }
        if (!password) {
            setError('กรุณาใส่รหัสผ่าน');
            setIsLoading(false);
            return;
        }

        // ตรวจรหัสที่ Firebase Authentication — ไม่มีรหัสผ่านในไฟล์เว็บ
        // สิทธิ์ที่ได้มาจากบัตรผ่าน ไม่ใช่จากรายชื่อในโค้ด
        try {
            const user = await signIn(username, password);
            onLogin(user);
            if (!mounted.current) return; // App เปลี่ยนหน้าไปแล้ว
            clearTimeout(settleTimer.current);
            settleTimer.current = setTimeout(() => {
                if (!mounted.current) return;
                setIsLoading(false);
                setError('เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
            }, 15000);
        } catch (err) {
            if (!mounted.current) return;
            setError(err instanceof LoginError ? err.message : 'เข้าสู่ระบบไม่สำเร็จ กรุณาลองใหม่');
            setIsLoading(false);
        }
    };

    const fieldBase = 'w-full h-14 rounded-2xl border-[1.5px] border-slate-200 bg-white text-slate-900 text-base font-medium outline-none transition-all focus:border-[#1E6BFF] focus:ring-4 focus:ring-blue-100 disabled:bg-slate-50';

    return (
        <div
            className={isModal
                ? 'fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-xl'
                : 'min-h-screen flex flex-col items-center justify-center px-4 py-8 relative overflow-hidden'}
            style={isModal ? undefined : { background: `linear-gradient(160deg, ${NAVY} 0%, #123A9C 62%, #1B4FC4 100%)`, fontFamily: "'Kanit', sans-serif" }}
        >
            {/* ลายพื้นหลังโค้งสีทองบาง ๆ (ตามเส้นทองของโลโก้) */}
            {!isModal && (
                <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
                    <div className="absolute -top-40 -right-40 w-[28rem] h-[28rem] rounded-full border-[3px] border-[#F5C518]/25" />
                    <div className="absolute -bottom-48 -left-40 w-[32rem] h-[32rem] rounded-full border-[3px] border-white/10" />
                </div>
            )}

            <motion.div
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                className="w-full max-w-[420px] relative z-10"
            >
                <div className="bg-white rounded-[28px] shadow-[0_24px_60px_-12px_rgba(6,21,69,0.55)] overflow-hidden" style={{ fontFamily: "'Kanit', sans-serif" }}>
                    {/* แถบทองบนสุด */}
                    <div className="h-1.5" style={{ background: 'linear-gradient(90deg, #E0A100, #F5C518, #E0A100)' }} />

                    {isModal && onClose && (
                        <button
                            onClick={onClose}
                            title="ปิด"
                            className="absolute top-5 right-5 w-10 h-10 rounded-full bg-slate-100 text-slate-500 hover:bg-slate-200 flex items-center justify-center"
                        >
                            <X size={20} />
                        </button>
                    )}

                    <div className="px-6 sm:px-8 pt-8 pb-7">
                        <div className="flex justify-center">
                            <img
                                src="/brand/neo-siam-logo.png"
                                alt="NEO SIAM Logistics & Transport"
                                className="w-[230px] max-w-full h-auto select-none"
                                draggable={false}
                            />
                        </div>
                        <div className="mt-5 text-center">
                            <h1 className="text-[26px] leading-tight font-semibold" style={{ color: NAVY }}>ระบบบริหารพาเลท</h1>
                            <p className="mt-1 text-sm text-slate-500">บริษัท นีโอสยาม โลจิสติกส์ แอนด์ ทรานสปอร์ต จำกัด</p>
                        </div>
                        <div className="mx-auto mt-5 mb-6 h-[3px] w-16 rounded-full" style={{ background: '#E0A100' }} />

                        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                            <div>
                                <label htmlFor="login-user" className="block mb-2 text-sm font-medium text-slate-600">บัญชีผู้ใช้ (สาขา)</label>
                                <div className="relative">
                                    <UserRound size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#0A4FE0] pointer-events-none" />
                                    <select
                                        id="login-user"
                                        name="username"
                                        value={username}
                                        onChange={(e) => { setUsername(e.target.value); setError(''); }}
                                        disabled={isLoading}
                                        className={`${fieldBase} pl-12 pr-11 appearance-none cursor-pointer ${username ? '' : 'text-slate-400'}`}
                                    >
                                        <option value="" disabled>เลือกบัญชีผู้ใช้</option>
                                        {AUTHORIZED_USERS.map(user => (
                                            <option className="text-slate-900" key={user.username} value={user.username}>
                                                {user.name}
                                            </option>
                                        ))}
                                    </select>
                                    <ChevronDown size={20} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                                </div>
                            </div>

                            <div>
                                <label htmlFor="login-pass" className="block mb-2 text-sm font-medium text-slate-600">รหัสผ่าน</label>
                                <div className="relative">
                                    <Lock size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#0A4FE0] pointer-events-none" />
                                    <input
                                        id="login-pass"
                                        name="password"
                                        type={showPassword ? 'text' : 'password'}
                                        value={password}
                                        onChange={(e) => { setPassword(e.target.value); setError(''); }}
                                        disabled={isLoading}
                                        autoComplete="current-password"
                                        className={`${fieldBase} pl-12 pr-14 placeholder:text-slate-300`}
                                        placeholder="กรอกรหัสผ่าน"
                                    />
                                    <button
                                        type="button"
                                        onClick={() => setShowPassword(v => !v)}
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-11 h-11 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-50"
                                        aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                                        title={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                                    >
                                        {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                                    </button>
                                </div>
                            </div>

                            <AnimatePresence>
                                {error && (
                                    <motion.div
                                        initial={{ opacity: 0, height: 0 }}
                                        animate={{ opacity: 1, height: 'auto' }}
                                        exit={{ opacity: 0, height: 0 }}
                                        className="px-4 py-3 rounded-2xl bg-red-50 border border-red-100 text-sm font-medium text-red-600 flex items-center gap-2"
                                        role="alert"
                                    >
                                        <X size={16} className="flex-shrink-0" />
                                        {error}
                                    </motion.div>
                                )}
                            </AnimatePresence>

                            <button
                                disabled={isLoading}
                                type="submit"
                                className="w-full h-14 rounded-2xl text-white text-lg font-semibold flex items-center justify-center gap-2.5 transition-all active:scale-[0.98] disabled:opacity-70 disabled:cursor-not-allowed"
                                style={{ background: `linear-gradient(180deg, #1E6BFF, ${BLUE})`, boxShadow: '0 10px 24px -8px rgba(10,79,224,0.55)' }}
                            >
                                {isLoading ? (
                                    <><Loader2 size={22} className="animate-spin" /> กำลังเข้าสู่ระบบ…</>
                                ) : (
                                    <><LogIn size={22} /> เข้าสู่ระบบ</>
                                )}
                            </button>
                        </form>
                    </div>

                    <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-100 flex items-center justify-center gap-2 text-xs text-slate-500">
                        <ShieldCheck size={15} className="text-[#0A4FE0]" />
                        ใช้งานเฉพาะพนักงานที่ได้รับอนุญาต
                    </div>
                </div>

                {!isModal && (
                    <p className="mt-6 text-center text-xs text-white/60" style={{ fontFamily: "'Kanit', sans-serif" }}>
                        © NEO SIAM Logistics &amp; Transport
                    </p>
                )}
            </motion.div>
        </div>
    );
};

export default LoginScreen;
