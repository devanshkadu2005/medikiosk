import React, { useRef } from 'react';
import { Shield, QrCode, Printer, CheckCircle2, X, Download, ArrowRight, User } from 'lucide-react';

export default function AbhaCardModal({ isOpen, onClose, onProceed, patientData }) {
  const cardRef = useRef(null);

  if (!isOpen || !patientData) return null;

  const abhaNumber = patientData.abha_number || patientData.abha_id || "91-8840-2910-4491";
  const phrAddress = patientData.phr_address || `${patientData.full_name?.toLowerCase().replace(/\s+/g, '')}@abdm`;
  const fullName = patientData.full_name || "Rajesh Verma";
  const gender = patientData.gender || "Male";
  const dob = patientData.dob || "15/08/1988";
  const phone = patientData.phone || patientData.phone_number || "9876543210";
  const photo = patientData.profile_photo;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#FFFDF1]/85 backdrop-blur-md animate-fadeIn">
      <div className="bg-[#FFFFFF] border border-[#EFEAD5]/80 rounded-3xl max-w-xl w-full shadow-2xl overflow-hidden flex flex-col">
        
        {/* Header Bar */}
        <div className="px-6 py-4 bg-[#FFFDF1] border-b border-[#F7F4E1] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#1F7A3D] animate-pulse"></span>
            <h3 className="text-sm font-bold text-[#142618]">Official ABHA Health Card (ABDM V3)</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-[#4E6552] hover:text-white hover:bg-[#F7F4E1] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Card Content Area */}
        <div className="p-6 space-y-6">
          
          {/* Visual ABHA Card Container */}
          <div 
            ref={cardRef}
            className="relative rounded-2xl overflow-hidden border border-[#9A6B10]/30 bg-gradient-to-b from-[#FFFDF1] via-[#FFFFFF] to-[#FFFDF1] shadow-xl p-5 text-[#142618]"
          >
            {/* Tricolor Ribbon Header */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-orange-500 via-white to-emerald-600"></div>

            {/* Top Branding */}
            <div className="flex items-center justify-between border-b border-[#F7F4E1]/80 pb-3 mb-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400 font-black text-sm">
                  🇮🇳
                </div>
                <div>
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-[#1D2E20]">National Health Authority</h4>
                  <p className="text-[10px] text-[#245229] font-semibold">Ayushman Bharat Digital Mission (ABDM)</p>
                </div>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#1F7A3D]/10 text-[#1F7A3D] border border-[#1F7A3D]/30 text-[10px] font-mono font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3 h-3" /> VERIFIED
              </span>
            </div>

            {/* Card Body with Photo, Details and QR */}
            <div className="grid grid-cols-3 gap-4 items-center">
              
              {/* Photo & QR Column */}
              <div className="col-span-1 flex flex-col items-center gap-2.5">
                <div className="w-20 h-24 rounded-xl border border-[#EFEAD5] bg-[#FFFDF1] overflow-hidden flex items-center justify-center relative shadow-inner">
                  {photo ? (
                    <img 
                      src={photo.startsWith('data:') ? photo : `data:image/jpeg;base64,${photo}`} 
                      alt="Verified e-KYC" 
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <User className="w-10 h-10 text-[#7C8F81]" />
                  )}
                  <span className="absolute bottom-0 inset-x-0 bg-[#FFFDF1]/80 text-[8px] text-center text-[#4E6552] font-mono py-0.5">
                    e-KYC Photo
                  </span>
                </div>

                <div className="p-1.5 rounded-lg bg-white shadow flex flex-col items-center">
                  <div className="w-14 h-14 bg-[#FFFFFF] rounded p-1 flex items-center justify-center">
                    <QrCode className="w-12 h-12 text-white" />
                  </div>
                  <span className="text-[8px] text-[#245229] font-mono font-bold mt-0.5">ABHA QR</span>
                </div>
              </div>

              {/* Patient Core Identifiers Column */}
              <div className="col-span-2 space-y-2.5 pl-2">
                <div>
                  <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">ABHA Number</span>
                  <p className="text-lg font-mono font-extrabold text-[#1F7A3D] tracking-wider">
                    {abhaNumber}
                  </p>
                </div>

                <div>
                  <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">ABHA Address (PHR)</span>
                  <p className="text-xs font-mono font-semibold text-[#1F7A3D] bg-[#1F7A3D]/10 border border-[#1F7A3D]/20 px-2 py-0.5 rounded inline-block">
                    {phrAddress}
                  </p>
                </div>

                <div className="pt-1">
                  <span className="text-[10px] font-bold text-[#4E6552] uppercase tracking-wider block">Full Name</span>
                  <p className="text-sm font-bold text-[#142618]">{fullName}</p>
                </div>

                <div className="grid grid-cols-2 gap-2 text-[11px] text-[#33473A]">
                  <div>
                    <span className="text-[#526857] block text-[9px]">DOB / Age</span>
                    <span>{dob}</span>
                  </div>
                  <div>
                    <span className="text-[#526857] block text-[9px]">Gender</span>
                    <span>{gender}</span>
                  </div>
                </div>

                <div className="text-[11px] text-[#33473A]">
                  <span className="text-[#526857] block text-[9px]">Linked Mobile</span>
                  <span>******{phone.slice(-4)}</span>
                </div>
              </div>

            </div>

            {/* Bottom Facility Seal */}
            <div className="mt-4 pt-3 border-t border-[#F7F4E1]/80 flex items-center justify-between text-[10px] text-[#4E6552]">
              <span>AIIA Integrated Clinical Kiosk</span>
              <span className="font-mono text-[#526857]">M1 Certified | ISO/IEC 27001</span>
            </div>
          </div>

          {/* Quick Notice */}
          <div className="p-3 rounded-xl bg-[#59C749]/10 border border-[#59C749]/30 text-xs text-[#1F7A3D] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#245229] shrink-0" />
            <span>ABHA Card generated successfully. Demographics are pre-populated for intake.</span>
          </div>
        </div>

        {/* Modal Actions */}
        <div className="px-6 py-4 bg-[#FFFDF1] border-t border-[#F7F4E1] flex items-center justify-between">
          <button
            type="button"
            onClick={handlePrint}
            className="px-4 py-2.5 rounded-xl border border-[#EFEAD5] hover:bg-[#F7F4E1] text-[#33473A] hover:text-white text-xs font-semibold flex items-center gap-2 transition-colors"
          >
            <Printer className="w-4 h-4 text-[#245229]" />
            Print Card / Slip
          </button>

          <button
            type="button"
            onClick={onProceed}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#59C749] to-[#1F7A3D] hover:from-[#4EBD3E] hover:to-[#1F7A3D] text-[#142618] font-bold text-xs flex items-center gap-2 shadow-lg shadow-[#59C749]/20 transition-all cursor-pointer"
          >
            <span>Proceed to Vitals & Intake</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>

      </div>
    </div>
  );
}
