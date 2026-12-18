use crate::schemas::{Language, ReasonCode, ScamType, TxnType};

pub fn reason_label(code: ReasonCode, language: Language) -> &'static str {
    match (code, language) {
        (ReasonCode::CollectRequest, Language::En) => {
            "This is a request to TAKE money from you, not give it"
        }
        (ReasonCode::CollectRequest, Language::Hi) => {
            "यह आपसे पैसे लेने की रिक्वेस्ट है, देने की नहीं"
        }
        (ReasonCode::CollectRequest, Language::Mr) => {
            "ही तुमच्याकडून पैसे घेण्याची विनंती आहे, देण्याची नाही"
        }
        (ReasonCode::NewPayee, Language::En) => "You have never paid this account before",
        (ReasonCode::NewPayee, Language::Hi) => "आपने इस खाते को पहले कभी पैसे नहीं भेजे",
        (ReasonCode::NewPayee, Language::Mr) => "तुम्ही या खात्याला यापूर्वी कधीही पैसे पाठवले नाहीत",
        (ReasonCode::OnCall, Language::En) => "You are on a phone call right now",
        (ReasonCode::OnCall, Language::Hi) => "आप अभी फ़ोन कॉल पर हैं",
        (ReasonCode::OnCall, Language::Mr) => "तुम्ही आत्ता फोन कॉलवर आहात",
        (ReasonCode::HighAmount, Language::En) => {
            "This amount is much bigger than you usually pay"
        }
        (ReasonCode::HighAmount, Language::Hi) => "यह रकम आपके आम भुगतान से बहुत ज़्यादा है",
        (ReasonCode::HighAmount, Language::Mr) => {
            "ही रक्कम तुमच्या नेहमीच्या पेमेंटपेक्षा खूप जास्त आहे"
        }
        (ReasonCode::OddHour, Language::En) => "It is very late at night",
        (ReasonCode::OddHour, Language::Hi) => "अभी बहुत रात हो चुकी है",
        (ReasonCode::OddHour, Language::Mr) => "आता खूप रात्र झाली आहे",
        (ReasonCode::Rushed, Language::En) => "You are paying very fast. Scammers rush people",
        (ReasonCode::Rushed, Language::Hi) => {
            "आप बहुत जल्दी में भुगतान कर रहे हैं। ठग जल्दबाज़ी करवाते हैं"
        }
        (ReasonCode::Rushed, Language::Mr) => {
            "तुम्ही खूप घाईत पैसे देत आहात. फसवणूक करणारे घाई करायला लावतात"
        }
        (ReasonCode::ReportedPayee, Language::En) => {
            "Other people have reported this account for fraud"
        }
        (ReasonCode::ReportedPayee, Language::Hi) => {
            "दूसरे लोगों ने इस खाते की धोखाधड़ी की शिकायत की है"
        }
        (ReasonCode::ReportedPayee, Language::Mr) => {
            "इतर लोकांनी या खात्याची फसवणुकीची तक्रार केली आहे"
        }
        (ReasonCode::MuleAccount, Language::En) => {
            "This account is receiving money from many scam victims"
        }
        (ReasonCode::MuleAccount, Language::Hi) => {
            "यह खाता कई ठगी के शिकार लोगों से पैसे ले रहा है"
        }
        (ReasonCode::MuleAccount, Language::Mr) => {
            "हे खाते अनेक फसवणूक झालेल्या लोकांकडून पैसे घेत आहे"
        }
        (ReasonCode::ScamText, Language::En) => "The message looks like a known scam",
        (ReasonCode::ScamText, Language::Hi) => "यह मैसेज एक जानी-पहचानी ठगी जैसा है",
        (ReasonCode::ScamText, Language::Mr) => "हा मेसेज ओळखीच्या फसवणुकीसारखा दिसतो",
    }
}

pub fn fallback_warning(scam_type: ScamType, language: Language, hard_stop: bool) -> (String, String) {
    let title = match (hard_stop, language) {
        (true, Language::En) => "Stop! This may be a scam",
        (true, Language::Hi) => "रुकिए! यह धोखा हो सकता है",
        (true, Language::Mr) => "थांबा! ही फसवणूक असू शकते",
        (false, Language::En) => "Please check before you pay",
        (false, Language::Hi) => "पैसे भेजने से पहले जाँच लें",
        (false, Language::Mr) => "पैसे देण्यापूर्वी तपासा",
    };

    let message = match (scam_type, language) {
        (ScamType::CollectRequestScam, Language::En) => {
            "This is a request to take money. If you enter your PIN, money will LEAVE your account. You will not receive anything."
        }
        (ScamType::CollectRequestScam, Language::Hi) => {
            "यह पैसे लेने की रिक्वेस्ट है। PIN डालने पर पैसा आपको मिलेगा नहीं, आपके खाते से जाएगा।"
        }
        (ScamType::CollectRequestScam, Language::Mr) => {
            "ही पैसे घेण्याची विनंती आहे. PIN टाकल्यास पैसे तुम्हाला मिळणार नाहीत, तुमच्या खात्यातून जातील."
        }
        (ScamType::KycScam, Language::En) => {
            "Banks never ask for money or your PIN to update KYC. If you pay, money will LEAVE your account. Cut the call."
        }
        (ScamType::KycScam, Language::Hi) => {
            "बैंक KYC के लिए कभी पैसे या PIN नहीं माँगता। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।"
        }
        (ScamType::KycScam, Language::Mr) => {
            "बँक KYC साठी कधीही पैसे किंवा PIN मागत नाही. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा."
        }
        (ScamType::FakeCustomerCare, Language::En) => {
            "Real customer care never asks you to pay a fee on a call. If you pay, money will LEAVE your account. Cut the call."
        }
        (ScamType::FakeCustomerCare, Language::Hi) => {
            "असली कस्टमर केयर कॉल पर कभी फीस नहीं माँगता। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।"
        }
        (ScamType::FakeCustomerCare, Language::Mr) => {
            "खरे कस्टमर केअर कॉलवर कधीही फी मागत नाही. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा."
        }
        (ScamType::DigitalArrest, Language::En) => {
            "Police and CBI never arrest anyone on a video call or ask for money. If you pay, money will LEAVE your account. Cut the call."
        }
        (ScamType::DigitalArrest, Language::Hi) => {
            "पुलिस या CBI कभी वीडियो कॉल पर गिरफ़्तार नहीं करती, न पैसे माँगती है। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।"
        }
        (ScamType::DigitalArrest, Language::Mr) => {
            "पोलीस किंवा CBI कधीही व्हिडिओ कॉलवर अटक करत नाहीत किंवा पैसे मागत नाहीत. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा."
        }
        (ScamType::Impersonation, Language::En) => {
            "Someone may be pretending to be a person or office you trust. If you pay, money will LEAVE your account. Call them back on a number you know."
        }
        (ScamType::Impersonation, Language::Hi) => {
            "कोई आपके भरोसेमंद व्यक्ति या दफ़्तर का नाम ले रहा हो सकता है। भुगतान करने पर पैसा आपके खाते से जाएगा। पहचान वाले नंबर पर वापस कॉल करें।"
        }
        (ScamType::Impersonation, Language::Mr) => {
            "कोणीतरी तुमच्या ओळखीच्या व्यक्तीचे किंवा कार्यालयाचे नाव वापरत असू शकते. पैसे दिल्यास ते तुमच्या खात्यातून जातील. ओळखीच्या नंबरवर परत कॉल करा."
        }
        (_, Language::En) => {
            "This payment looks risky. If you enter your PIN, money will LEAVE your account. Take a minute and check who you are paying."
        }
        (_, Language::Hi) => {
            "यह भुगतान जोखिम भरा लगता है। PIN डालने पर पैसा आपके खाते से जाएगा। एक मिनट रुककर देखें कि आप किसे पैसे दे रहे हैं।"
        }
        (_, Language::Mr) => {
            "हे पेमेंट धोकादायक वाटते. PIN टाकल्यास पैसे तुमच्या खात्यातून जातील. एक मिनिट थांबून तुम्ही कोणाला पैसे देत आहात ते तपासा."
        }
    };

    (title.to_string(), message.to_string())
}

pub fn next_steps(language: Language) -> Vec<String> {
    match language {
        Language::En => vec![
            "Call 1930 (National Cybercrime Helpline) immediately".to_string(),
            "Submit this draft at cybercrime.gov.in".to_string(),
            "Inform your bank to raise a dispute".to_string(),
        ],
        Language::Hi => vec![
            "तुरंत 1930 (राष्ट्रीय साइबर अपराध हेल्पलाइन) पर कॉल करें".to_string(),
            "यह ड्राफ़्ट cybercrime.gov.in पर जमा करें".to_string(),
            "विवाद दर्ज करने के लिए अपने बैंक को सूचित करें".to_string(),
        ],
        Language::Mr => vec![
            "लगेच 1930 (राष्ट्रीय सायबर गुन्हे हेल्पलाइन) वर कॉल करा".to_string(),
            "हा मसुदा cybercrime.gov.in वर सबमिट करा".to_string(),
            "तक्रार नोंदवण्यासाठी तुमच्या बँकेला कळवा".to_string(),
        ],
    }
}

fn format_rupees(amount: f64) -> String {
    let rounded = format!("{amount:.2}");
    let mut parts = rounded.split('.');
    let int_part = parts.next().unwrap_or("0");
    let dec_part = parts.next().unwrap_or("00");
    let mut chars: Vec<char> = int_part.chars().collect();
    let mut out = String::new();
    let mut count = 0;
    while let Some(c) = chars.pop() {
        if count > 0 && count % 3 == 0 {
            out.push(',');
        }
        out.push(c);
        count += 1;
    }
    let int_formatted: String = out.chars().rev().collect();
    format!("Rs {int_formatted}.{dec_part}")
}

pub struct ComplaintTxnInfo<'a> {
    pub txn_id: &'a str,
    pub payee_vpa: &'a str,
    pub payee_name: Option<&'a str>,
    pub amount: f64,
    pub txn_type: TxnType,
    pub scam_type: ScamType,
    pub when_text: &'a str,
}

pub fn fallback_complaint(
    txn: &ComplaintTxnInfo<'_>,
    victim_statement: &str,
    language: Language,
) -> String {
    let amount = format_rupees(txn.amount);
    let statement = victim_statement.trim();
    match language {
        Language::Hi => format!(
            "मैं यह शिकायत एक ऑनलाइन धोखाधड़ी के बारे में दर्ज कर रहा/रही हूँ। {} को मेरे UPI खाते से UPI ID {} पर {} का लेन-देन (ID: {}) हुआ। मेरे अनुसार घटना: {} मेरा अनुरोध है कि इस UPI ID की जाँच की जाए, राशि रोकी जाए और मुझे वापस दिलाई जाए।",
            txn.when_text, txn.payee_vpa, amount, txn.txn_id, statement
        ),
        Language::Mr => format!(
            "मी ऑनलाइन फसवणुकीबद्दल ही तक्रार नोंदवत आहे. {} रोजी माझ्या UPI खात्यातून UPI ID {} ला {} चा व्यवहार (ID: {}) झाला. माझ्या माहितीनुसार घटना: {} या UPI ID ची चौकशी करावी, रक्कम गोठवावी आणि मला परत मिळवून द्यावी ही विनंती.",
            txn.when_text, txn.payee_vpa, amount, txn.txn_id, statement
        ),
        Language::En => {
            let scheme = match txn.scam_type {
                ScamType::CollectRequestScam => "a UPI collect request disguised as a refund",
                ScamType::FakeCustomerCare => "a fake customer care call",
                ScamType::KycScam => "a fake KYC update request",
                ScamType::DigitalArrest => {
                    "a 'digital arrest' call from people posing as officials"
                }
                ScamType::Impersonation => "impersonation of a trusted person or office",
                ScamType::None | ScamType::Unknown => "a fraudulent payment request",
            };
            let action = if txn.txn_type == TxnType::Collect {
                format!(
                    "I approved a UPI collect request of {} raised by the UPI ID {}",
                    amount, txn.payee_vpa
                )
            } else {
                format!(
                    "I sent a UPI payment of {} to the UPI ID {}",
                    amount, txn.payee_vpa
                )
            };
            let display_suffix = txn
                .payee_name
                .filter(|s| !s.trim().is_empty())
                .map(|n| format!(" (shown as '{}')", n))
                .unwrap_or_default();
            format!(
                "I am reporting an online financial fraud. On {} {}{}. Transaction reference: {}. I believe this was {}. In my words: {} I request that the receiving account be investigated and frozen, and that the amount be recovered.",
                txn.when_text, action, display_suffix, txn.txn_id, scheme, statement
            )
        }
    }
}
