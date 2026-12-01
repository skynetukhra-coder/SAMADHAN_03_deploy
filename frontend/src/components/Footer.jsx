import React, { useState } from 'react';
import { useLocation } from 'react-router-dom';

const INFO_CONTENT = {
  privacy: {
    title: 'Privacy Policy',
    body: 'SAMADHAN collects DDO/PSA office, representative, and pension case details solely for grievance resolution, token allocation, and service quality tracking under O/o The Pr.AG (A&E), West Bengal.'
  },
  terms: {
    title: 'Terms of Use',
    body: 'This portal is intended for authorized Drawing & Disbursing Officers (DDOs), Pension Sanctioning Authorities (PSAs), and Indian Audit & Accounts Department officials for official service facilitation.'
  },
  contact: {
    title: 'Contact Us',
    body: 'Office of the Principal Accountant General (A&E), West Bengal — SAMADHAN Facilitation Desk. For token or pension case queries, please register a request or visit the allocated table.'
  }
};

export default function Footer() {
  const location = useLocation();
  const [infoKey, setInfoKey] = useState(null);

  // Hide global dark footer on BO dashboard since it renders its own light footer inline
  if (location.pathname === '/dashboard' || location.pathname === '/bo_dashboard') {
    return null;
  }

  return (
    <>
      <footer className="bg-govBlue text-white border-t border-govGold py-4 px-6 md:px-12 flex flex-col sm:flex-row items-center justify-between mt-auto relative z-10 text-xs tracking-wide">
        <div className="mb-2 sm:mb-0 opacity-80">
          &copy; {new Date().getFullYear()} SAMADHAN. All rights reserved.
        </div>

        <div className="flex items-center space-x-4 opacity-90">
          <button type="button" onClick={() => setInfoKey('privacy')} className="hover:text-govGold-light transition-colors cursor-pointer">
            Privacy Policy
          </button>
          <span className="text-govGold">|</span>
          <button type="button" onClick={() => setInfoKey('terms')} className="hover:text-govGold-light transition-colors cursor-pointer">
            Terms of Use
          </button>
          <span className="text-govGold">|</span>
          <button type="button" onClick={() => setInfoKey('contact')} className="hover:text-govGold-light transition-colors cursor-pointer">
            Contact Us
          </button>
        </div>
      </footer>

      {infoKey && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={() => setInfoKey(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-gray-200 text-left" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-extrabold text-govBlue font-serif mb-2">{INFO_CONTENT[infoKey].title}</h3>
            <p className="text-sm text-gray-600 leading-relaxed mb-5">{INFO_CONTENT[infoKey].body}</p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setInfoKey(null)}
                className="px-4 py-2 bg-govBlue hover:bg-govBlue-dark text-white text-xs font-bold rounded-lg uppercase tracking-wider cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
