from pathlib import Path

import pytest
from kernel_fixtures import BASE, Services


@pytest.fixture
def host(tmp_path: Path) -> Services:
    services = Services(tmp_path)
    services.target.path.write_bytes(BASE)
    services.drafts.initialize("demo", services.codec.deserialize(BASE))
    return services
