"""Allow only approved HTTPS origins in generated external-link fields."""
from urllib.parse import urlsplit
import re
APPROVED_HOSTS = frozenset(('www.mobiliteit.lu','mobiliteit.lu','data.public.lu','creativecommons.org'))

def approved_url(value):
    if not isinstance(value,str) or not value.startswith('https://') or re.search(r'[\s\\\x00-\x1f\x7f]',value):
        return None
    try:
        u=urlsplit(value)
        if (u.scheme!='https' or u.hostname not in APPROVED_HOSTS or u.username is not None or
            u.password is not None or u.port not in (None,443) or
            u.netloc.lower() not in (u.hostname,u.hostname+':443')):
            return None
        return value
    except ValueError:
        return None

def require_url(value):
    approved=approved_url(value)
    if approved is None:
        raise ValueError('Unapproved external HTTPS URL in source metadata')
    return approved

def validate_urls(value):
    """Check all URL-bearing keys in official metadata, including source page URLs."""
    if isinstance(value,dict):
        for key,item in value.items():
            if key.lower() in ('url','source','schoolsource','nightsource') and item!='':
                require_url(item)
            else:
                validate_urls(item)
    elif isinstance(value,list):
        for item in value:
            validate_urls(item)
