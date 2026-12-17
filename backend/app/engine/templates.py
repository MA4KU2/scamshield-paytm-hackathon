"""Non-LLM fallback text: warnings per scam_type x language, reason labels, complaint drafts.

Used when the LLM is unavailable (offline venue, timeout, bad output). Hindi and Marathi
strings were machine-drafted.
"""
from __future__ import annotations

# TODO: native speaker review (Hindi + Marathi): every "hi" and "mr" string in this file.

REASON_LABELS: dict[str, dict[str, str]] = {
    "COLLECT_REQUEST": {
        "en": "This is a request to TAKE money from you, not give it",
        "hi": "यह आपसे पैसे लेने की रिक्वेस्ट है, देने की नहीं",  # TODO: native speaker review
        "mr": "ही तुमच्याकडून पैसे घेण्याची विनंती आहे, देण्याची नाही",  # TODO: native speaker review
    },
    "NEW_PAYEE": {
        "en": "You have never paid this account before",
        "hi": "आपने इस खाते को पहले कभी पैसे नहीं भेजे",  # TODO: native speaker review
        "mr": "तुम्ही या खात्याला यापूर्वी कधीही पैसे पाठवले नाहीत",  # TODO: native speaker review
    },
    "ON_CALL": {
        "en": "You are on a phone call right now",
        "hi": "आप अभी फ़ोन कॉल पर हैं",  # TODO: native speaker review
        "mr": "तुम्ही आत्ता फोन कॉलवर आहात",  # TODO: native speaker review
    },
    "HIGH_AMOUNT": {
        "en": "This amount is much bigger than you usually pay",
        "hi": "यह रकम आपके आम भुगतान से बहुत ज़्यादा है",  # TODO: native speaker review
        "mr": "ही रक्कम तुमच्या नेहमीच्या पेमेंटपेक्षा खूप जास्त आहे",  # TODO: native speaker review
    },
    "ODD_HOUR": {
        "en": "It is very late at night",
        "hi": "अभी बहुत रात हो चुकी है",  # TODO: native speaker review
        "mr": "आता खूप रात्र झाली आहे",  # TODO: native speaker review
    },
    "RUSHED": {
        "en": "You are paying very fast. Scammers rush people",
        "hi": "आप बहुत जल्दी में भुगतान कर रहे हैं। ठग जल्दबाज़ी करवाते हैं",  # TODO: native speaker review
        "mr": "तुम्ही खूप घाईत पैसे देत आहात. फसवणूक करणारे घाई करायला लावतात",  # TODO: native speaker review
    },
    "REPORTED_PAYEE": {
        "en": "Other people have reported this account for fraud",
        "hi": "दूसरे लोगों ने इस खाते की धोखाधड़ी की शिकायत की है",  # TODO: native speaker review
        "mr": "इतर लोकांनी या खात्याची फसवणुकीची तक्रार केली आहे",  # TODO: native speaker review
    },
    "MULE_ACCOUNT": {
        "en": "This account is receiving money from many scam victims",
        "hi": "यह खाता कई ठगी के शिकार लोगों से पैसे ले रहा है",  # TODO: native speaker review
        "mr": "हे खाते अनेक फसवणूक झालेल्या लोकांकडून पैसे घेत आहे",  # TODO: native speaker review
    },
    "SCAM_TEXT": {
        "en": "The message looks like a known scam",
        "hi": "यह मैसेज एक जानी-पहचानी ठगी जैसा है",  # TODO: native speaker review
        "mr": "हा मेसेज ओळखीच्या फसवणुकीसारखा दिसतो",  # TODO: native speaker review
    },
}

_TITLE_STOP = {
    "en": "Stop! This may be a scam",
    "hi": "रुकिए! यह धोखा हो सकता है",  # TODO: native speaker review
    "mr": "थांबा! ही फसवणूक असू शकते",  # TODO: native speaker review
}
_TITLE_WARN = {
    "en": "Please check before you pay",
    "hi": "पैसे भेजने से पहले जाँच लें",  # TODO: native speaker review
    "mr": "पैसे देण्यापूर्वी तपासा",  # TODO: native speaker review
}

WARNING_MESSAGES: dict[str, dict[str, str]] = {
    "collect_request_scam": {
        "en": "This is a request to take money. If you enter your PIN, money will LEAVE your account. You will not receive anything.",
        "hi": "यह पैसे लेने की रिक्वेस्ट है। PIN डालने पर पैसा आपको मिलेगा नहीं, आपके खाते से जाएगा।",  # TODO: native speaker review
        "mr": "ही पैसे घेण्याची विनंती आहे. PIN टाकल्यास पैसे तुम्हाला मिळणार नाहीत, तुमच्या खात्यातून जातील.",  # TODO: native speaker review
    },
    "kyc_scam": {
        "en": "Banks never ask for money or your PIN to update KYC. If you pay, money will LEAVE your account. Cut the call.",
        "hi": "बैंक KYC के लिए कभी पैसे या PIN नहीं माँगता। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।",  # TODO: native speaker review
        "mr": "बँक KYC साठी कधीही पैसे किंवा PIN मागत नाही. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा.",  # TODO: native speaker review
    },
    "fake_customer_care": {
        "en": "Real customer care never asks you to pay a fee on a call. If you pay, money will LEAVE your account. Cut the call.",
        "hi": "असली कस्टमर केयर कॉल पर कभी फीस नहीं माँगता। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।",  # TODO: native speaker review
        "mr": "खरे कस्टमर केअर कॉलवर कधीही फी मागत नाही. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा.",  # TODO: native speaker review
    },
    "digital_arrest": {
        "en": "Police and CBI never arrest anyone on a video call or ask for money. If you pay, money will LEAVE your account. Cut the call.",
        "hi": "पुलिस या CBI कभी वीडियो कॉल पर गिरफ़्तार नहीं करती, न पैसे माँगती है। भुगतान करने पर पैसा आपके खाते से जाएगा। कॉल काट दें।",  # TODO: native speaker review
        "mr": "पोलीस किंवा CBI कधीही व्हिडिओ कॉलवर अटक करत नाहीत किंवा पैसे मागत नाहीत. पैसे दिल्यास ते तुमच्या खात्यातून जातील. कॉल कट करा.",  # TODO: native speaker review
    },
    "impersonation": {
        "en": "Someone may be pretending to be a person or office you trust. If you pay, money will LEAVE your account. Call them back on a number you know.",
        "hi": "कोई आपके भरोसेमंद व्यक्ति या दफ़्तर का नाम ले रहा हो सकता है। भुगतान करने पर पैसा आपके खाते से जाएगा। पहचान वाले नंबर पर वापस कॉल करें।",  # TODO: native speaker review
        "mr": "कोणीतरी तुमच्या ओळखीच्या व्यक्तीचे किंवा कार्यालयाचे नाव वापरत असू शकते. पैसे दिल्यास ते तुमच्या खात्यातून जातील. ओळखीच्या नंबरवर परत कॉल करा.",  # TODO: native speaker review
    },
    "unknown": {
        "en": "This payment looks risky. If you enter your PIN, money will LEAVE your account. Take a minute and check who you are paying.",
        "hi": "यह भुगतान जोखिम भरा लगता है। PIN डालने पर पैसा आपके खाते से जाएगा। एक मिनट रुककर देखें कि आप किसे पैसे दे रहे हैं।",  # TODO: native speaker review
        "mr": "हे पेमेंट धोकादायक वाटते. PIN टाकल्यास पैसे तुमच्या खात्यातून जातील. एक मिनिट थांबून तुम्ही कोणाला पैसे देत आहात ते तपासा.",  # TODO: native speaker review
    },
}
WARNING_MESSAGES["none"] = WARNING_MESSAGES["unknown"]


def reason_label(code: str, language: str) -> str:
    return REASON_LABELS[code].get(language) or REASON_LABELS[code]["en"]


def fallback_warning(scam_type: str, language: str, hard_stop: bool) -> dict[str, str]:
    messages = WARNING_MESSAGES.get(scam_type) or WARNING_MESSAGES["unknown"]
    titles = _TITLE_STOP if hard_stop else _TITLE_WARN
    return {"title": titles.get(language, titles["en"]), "message": messages.get(language, messages["en"])}


NEXT_STEPS: dict[str, list[str]] = {
    "en": [
        "Call 1930 (National Cybercrime Helpline) immediately",
        "Submit this draft at cybercrime.gov.in",
        "Inform your bank to raise a dispute",
    ],
    "hi": [  # TODO: native speaker review
        "तुरंत 1930 (राष्ट्रीय साइबर अपराध हेल्पलाइन) पर कॉल करें",
        "यह ड्राफ़्ट cybercrime.gov.in पर जमा करें",
        "विवाद दर्ज करने के लिए अपने बैंक को सूचित करें",
    ],
    "mr": [  # TODO: native speaker review
        "लगेच 1930 (राष्ट्रीय सायबर गुन्हे हेल्पलाइन) वर कॉल करा",
        "हा मसुदा cybercrime.gov.in वर सबमिट करा",
        "तक्रार नोंदवण्यासाठी तुमच्या बँकेला कळवा",
    ],
}

_SCAM_TYPE_TEXT = {
    "collect_request_scam": "a UPI collect request disguised as a refund",
    "fake_customer_care": "a fake customer care call",
    "kyc_scam": "a fake KYC update request",
    "digital_arrest": "a 'digital arrest' call from people posing as officials",
    "impersonation": "impersonation of a trusted person or office",
    "none": "a fraudulent payment request",
    "unknown": "a fraudulent payment request",
}


def fallback_complaint(txn: dict, victim_statement: str, language: str) -> str:
    """First-person draft for cybercrime.gov.in. Built from logged facts only."""
    when = txn["when_text"]
    scheme = _SCAM_TYPE_TEXT.get(txn["scam_type"], _SCAM_TYPE_TEXT["unknown"])
    amount = f"Rs {txn['amount']:,.2f}"
    action = (f"I approved a UPI collect request of {amount} raised by the UPI ID {txn['payee_vpa']}"
              if txn["txn_type"] == "collect"
              else f"I sent a UPI payment of {amount} to the UPI ID {txn['payee_vpa']}")
    if language == "hi":  # TODO: native speaker review
        return (
            f"मैं यह शिकायत एक ऑनलाइन धोखाधड़ी के बारे में दर्ज कर रहा/रही हूँ। {when} को मेरे UPI खाते से "
            f"UPI ID {txn['payee_vpa']} पर {amount} का लेन-देन (ID: {txn['txn_id']}) हुआ। "
            f"मेरे अनुसार घटना: {victim_statement.strip()} "
            f"मेरा अनुरोध है कि इस UPI ID की जाँच की जाए, राशि रोकी जाए और मुझे वापस दिलाई जाए।"
        )
    if language == "mr":  # TODO: native speaker review
        return (
            f"मी ऑनलाइन फसवणुकीबद्दल ही तक्रार नोंदवत आहे. {when} रोजी माझ्या UPI खात्यातून "
            f"UPI ID {txn['payee_vpa']} ला {amount} चा व्यवहार (ID: {txn['txn_id']}) झाला. "
            f"माझ्या माहितीनुसार घटना: {victim_statement.strip()} "
            f"या UPI ID ची चौकशी करावी, रक्कम गोठवावी आणि मला परत मिळवून द्यावी ही विनंती."
        )
    return (
        f"I am reporting an online financial fraud. On {when} {action}"
        + (f" (shown as '{txn['payee_name']}')" if txn.get("payee_name") else "")
        + f". Transaction reference: {txn['txn_id']}. "
        f"I believe this was {scheme}. In my words: {victim_statement.strip()} "
        f"I request that the receiving account be investigated and frozen, and that the amount be recovered."
    )
