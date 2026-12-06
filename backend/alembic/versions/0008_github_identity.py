"""Store the stable GitHub identity for OAuth accounts."""
from alembic import op
import sqlalchemy as sa

revision = "0008_github_identity"
down_revision = "0007_snapshot_origin"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("github_id", sa.String(32), nullable=True))
    op.create_unique_constraint("uq_users_github_id", "users", ["github_id"])


def downgrade():
    op.drop_constraint("uq_users_github_id", "users", type_="unique")
    op.drop_column("users", "github_id")
